const PWA = (function () {
  "use strict";
  const ua = navigator.userAgent || "";
  const isIOS = (/iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) && !window.MSStream;
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  const isInAppBrowser = /\bLine\/|FBAN|FBAV|FB_IAB|Instagram|MicroMessenger|; wv\)/i.test(ua);
  const isLoginPage = /login\.html$/i.test(window.location.pathname);

  const KEYS = {
    seenNews: "emp_seen_news_ids"
  };
  const NEWS_POLL_MS = 5 * 60 * 1000;

  let deferredPrompt = null;
  let lastNewsCheckAt = 0;
  let oneSignalAppId = "";
  let oneSignalReady = false;
  let lastSavedSubPayload = "";
  let oneSignalAppIdPromise = null;
  const NEWS_CHECK_COOLDOWN_MS = 60 * 1000;
  const ONESIGNAL_APP_ID_CACHE_KEY = "emp_onesignal_app_id";

  function tr(key, fallback, vars) {
    return (typeof I18n !== "undefined") ? I18n.t(key, vars) : fallback;
  }

  function toast(message, type, duration) {
    if (typeof Utils !== "undefined" && Utils.showToast) {
      Utils.showToast(message, type || "info", duration || 4000);
    }
  }

  function isLoggedIn() {
    return typeof Auth === "undefined" ? true : Auth.isLoggedIn();
  }

  function init() {
    registerServiceWorker();
    initOneSignal();
    injectInstallMenuItem();
    setupNotificationButton();
    updateInstallEntryPoints();
    startNewsWatcher();
    if (isLoggedIn() && getNotificationPermission() === "granted") {
      try {
        const syncedKey = "pwa_push_synced_" + ((Auth.getUser() || {}).employeeId || "");
        if (!sessionStorage.getItem(syncedKey)) {
          resolveOneSignalAppId().then((appId) => {
            if (!appId && !sessionStorage.getItem(syncedKey)) {
              subscribeUserToPush();
            }
          }).catch(() => {});
        }
      } catch (e) {}
    }
  }

  function resolveOneSignalAppId() {
    if (typeof CONFIG !== "undefined" && CONFIG.ONESIGNAL_APP_ID && CONFIG.ONESIGNAL_APP_ID.trim()) {
      return Promise.resolve(CONFIG.ONESIGNAL_APP_ID.trim());
    }
    try {
      const cached = sessionStorage.getItem(ONESIGNAL_APP_ID_CACHE_KEY);
      if (cached) return Promise.resolve(cached);
    } catch (e) {}
    if (oneSignalAppIdPromise) return oneSignalAppIdPromise;
    oneSignalAppIdPromise = (async () => {
      if (typeof API !== "undefined" && API.get) {
        try {
          const res = await API.get("getPushConfig");
          if (res && res.success && res.configured && res.appId) {
            try { sessionStorage.setItem(ONESIGNAL_APP_ID_CACHE_KEY, res.appId); } catch (e) {}
            return res.appId;
          }
        } catch (e) {}
      }
      return "";
    })();
    return oneSignalAppIdPromise;
  }

  function loadOneSignalScript() {
    return new Promise((resolve) => {
      if (window.__oneSignalSdkLoaded) return resolve(true);
      const existing = document.querySelector('script[src*="OneSignalSDK.page.js"]');
      if (existing) {
        existing.addEventListener("load", () => resolve(true));
        existing.addEventListener("error", () => resolve(false));
        return;
      }
      const s = document.createElement("script");
      s.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js";
      s.defer = true;
      s.onload = () => { window.__oneSignalSdkLoaded = true; resolve(true); };
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
  }

  async function initOneSignal() {
    if (isInAppBrowser || !("serviceWorker" in navigator)) return;
    const appId = await resolveOneSignalAppId();
    if (!appId) return;
    oneSignalAppId = appId;

    const loaded = await loadOneSignalScript();
    if (!loaded) return;

    const basePath = new URL("./", window.location.href).pathname;
    const swPath = (basePath + "OneSignalSDKWorker.js").replace(/^\/+/, "");
    const swScope = basePath + "push/onesignal/";

    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async function (OneSignal) {
      try {
        await OneSignal.init({
          appId: appId,
          serviceWorkerPath: swPath,
          serviceWorkerParam: { scope: swScope }
        });
        oneSignalReady = true;
        if (isLoggedIn()) {
          const user = (typeof Auth !== "undefined" && Auth.getUser()) || null;
          if (user && user.employeeId && typeof OneSignal.login === "function") {
            OneSignal.login(String(user.employeeId)).catch(() => {});
          }
          if (getNotificationPermission() === "granted") {
            subscribeUserToPush();
          }
        }
      } catch (err) {
        console.warn("[PWA] OneSignal init note:", err && err.message ? err.message : err);
      }
    });
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    const doRegister = () => {
      navigator.serviceWorker.register("./sw.js")
        .then((reg) => console.log("ServiceWorker registered with scope:", reg.scope))
        .catch((err) => console.warn("ServiceWorker registration failed:", err));
    };
    if (document.readyState === "complete") doRegister();
    else window.addEventListener("load", doRegister);
  }

  function setupInstallListeners() {
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPrompt = e;
      updateInstallEntryPoints();
    });

    window.addEventListener("appinstalled", () => {
      deferredPrompt = null;
      updateInstallEntryPoints();
      toast(tr("pwa_installed_toast", "🎉 ติดตั้งเรียบร้อย เปิดจากหน้าจอหลักได้เลย"), "success", 5000);
    });
  }

  async function promptInstall() {
    if (isStandalone) {
      toast(tr("pwa_already_installed", "แอปนี้ติดตั้งไว้บนเครื่องแล้ว"), "info");
      return;
    }

    if (deferredPrompt) {
      const promptEvent = deferredPrompt;
      deferredPrompt = null;
      updateInstallEntryPoints();
      try {
        promptEvent.prompt();
        await promptEvent.userChoice;
      } catch (err) {
        console.warn("Install prompt failed:", err);
      }
      return;
    }

    if (isInAppBrowser) return openGuide("inapp");
    if (isIOS) return openGuide("ios");

    openGuide("android");
  }

  function injectInstallMenuItem() {
    const navLinks = document.getElementById("navLinks");
    if (!navLinks || document.getElementById("navInstallItem") || isStandalone) return;

    const esc = (s) => (typeof Utils !== "undefined" && Utils.escapeHtml) ? Utils.escapeHtml(s) : String(s || "");
    const label = tr("nav_install_pwa_full", "ติดตั้งแอปบนเครื่อง");
    const li = document.createElement("li");
    li.id = "navInstallItem";
    li.className = "nav-install-item";
    li.innerHTML = '<a href="#" class="nav-link" data-i18n="nav_install_pwa_full">📲 ' + esc(label) + "</a>";
    navLinks.appendChild(li);

    li.querySelector("a").addEventListener("click", (e) => {
      e.preventDefault();
      navLinks.classList.remove("show");
      promptInstall();
    });
  }

  function updateInstallEntryPoints() {
    const navBtn = document.getElementById("navBtnInstallPWA");
    if (navBtn) navBtn.style.display = (!isStandalone && deferredPrompt) ? "inline-flex" : "none";

    const item = document.getElementById("navInstallItem");
    if (item) {
      const available = !isStandalone && (Boolean(deferredPrompt) || isIOS || isInAppBrowser);
      item.classList.toggle("is-available", available);
    }
  }

  function closeGuide() {
    const modal = document.getElementById("pwaGuideModal");
    if (!modal) return;
    modal.classList.remove("show");
    document.body.style.overflow = "";
    setTimeout(() => modal.remove(), 250);
  }

  function openGuide(kind) {
    const old = document.getElementById("pwaGuideModal");
    if (old) old.remove();

    const isInApp = kind === "inapp";
    const isAndroid = kind === "android";
    const title = isInApp
      ? "เปิดด้วยเบราว์เซอร์เพื่อติดตั้ง"
      : (isAndroid ? "ติดตั้งบน Android / คอมพิวเตอร์" : "ติดตั้งบน iPhone / iPad");
    const intro = isInApp
      ? "เบราว์เซอร์ในแอป LINE / Facebook ติดตั้งแอปไม่ได้ ให้เปิดหน้านี้ด้วย Safari หรือ Chrome ก่อน"
      : (isAndroid
        ? "ใช้ Google Chrome (หรือ Edge) แล้วติดตั้งด้วยตนเองตามขั้นตอนนี้"
        : "ทำตามขั้นตอนนี้ใน Safari เพื่อเพิ่ม Employee Portal ลงหน้าจอโฮม");
    const steps = isInApp
      ? [
          "แตะปุ่ม <strong>⋯</strong> หรือ <strong>⋮</strong> ที่มุมจอ",
          "เลือก <strong>เปิดในเบราว์เซอร์</strong> (Open in browser)",
          "ในเบราว์เซอร์ที่เปิดขึ้น ให้ติดตั้งตามข้อความที่แสดง"
        ]
      : (isAndroid
        ? [
            "แตะเมนู <strong>⋮</strong> ที่มุมขวาบนของ Chrome",
            "เลือก <strong>ติดตั้งแอป</strong> หรือ <strong>เพิ่มลงในหน้าจอหลัก</strong> (Install app / Add to Home screen)",
            "กด <strong>ติดตั้ง</strong> แล้วเปิดแอปจากหน้าจอหลัก (ต้องเปิดผ่าน https:// และไม่ใช่โหมดไม่ระบุตัวตน)"
          ]
        : [
            "แตะปุ่ม <strong>แชร์</strong> 📤 (ด้านล่างของ Safari หรือมุมบนขวาบน iPad)",
            "เลื่อนลงแล้วเลือก <strong>เพิ่มไปยังหน้าจอโฮม</strong>",
            "กด <strong>เพิ่ม</strong> แล้วเปิดแอปจากหน้าจอโฮม จะเปิดรับแจ้งเตือนข่าวได้ (iOS 16.4 ขึ้นไป)"
          ]);

    const modal = document.createElement("div");
    modal.id = "pwaGuideModal";
    modal.className = "modal-backdrop";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.innerHTML = `
      <div class="modal-content" style="max-width: 440px;">
        <div class="modal-header">
          <h3 class="modal-title">${title}</h3>
          <button type="button" class="modal-close" data-act="close" aria-label="ปิด">✕</button>
        </div>
        <div class="modal-body">
          <p class="pwa-guide-intro">${intro}</p>
          <ol class="pwa-steps">
            ${steps.map((s, i) => `<li><span class="pwa-step-num">${i + 1}</span><span>${s}</span></li>`).join("")}
          </ol>
        </div>
        <div class="modal-footer">
          ${isInApp ? '<button type="button" class="btn btn-secondary" data-act="copy">คัดลอกลิงก์</button>' : ""}
          <button type="button" class="btn btn-primary" data-act="close">เข้าใจแล้ว</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => modal.classList.add("show"));

    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeGuide();
    });
    modal.querySelectorAll('[data-act="close"]').forEach((btn) => btn.addEventListener("click", closeGuide));

    const copyBtn = modal.querySelector('[data-act="copy"]');
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        const link = window.location.href.split("#")[0];
        try {
          await navigator.clipboard.writeText(link);
          toast("คัดลอกลิงก์แล้ว นำไปเปิดใน Safari หรือ Chrome ได้เลย", "success");
        } catch (err) {
          toast("คัดลอกอัตโนมัติไม่ได้ กรุณากดค้างที่แถบที่อยู่เพื่อคัดลอก", "warning", 5000);
        }
      });
    }

    const onKey = (e) => {
      if (e.key === "Escape") {
        closeGuide();
        document.removeEventListener("keydown", onKey);
      }
    };
    document.addEventListener("keydown", onKey);
  }

  function isNotificationSupported() {
    return ("Notification" in window) && ("serviceWorker" in navigator);
  }

  function getNotificationPermission() {
    return isNotificationSupported() ? Notification.permission : "unsupported";
  }

  async function requestNotificationPermission() {
    if (!isNotificationSupported()) {
      toast(tr("pwa_notif_unsupported", "อุปกรณ์นี้ไม่รองรับการแจ้งเตือน (บน iPhone ต้องติดตั้งแอปลงหน้าจอโฮมก่อน)"), "warning", 5000);
      return "unsupported";
    }

    try {
      let permission = "default";
      if (oneSignalReady && window.OneSignal && window.OneSignal.Notifications) {
        await window.OneSignal.Notifications.requestPermission();
        permission = Notification.permission;
        if (permission === "granted" && window.OneSignal.User && window.OneSignal.User.PushSubscription) {
          try { await window.OneSignal.User.PushSubscription.optIn(); } catch (e) {}
          const user = (typeof Auth !== "undefined" && Auth.getUser()) || null;
          if (user && user.employeeId && typeof window.OneSignal.login === "function") {
            try { await window.OneSignal.login(String(user.employeeId)); } catch (e) {}
          }
        }
      } else {
        permission = await Notification.requestPermission();
      }
      updateNotificationButtonUI(permission);

      if (permission === "granted") {
        toast(tr("pwa_notif_enabled", "🔔 เปิดการแจ้งเตือนข่าวใหม่แล้ว"), "success", 3500);
        checkNewNewsAndNotify();
        subscribeUserToPush();
      } else if (permission === "denied") {
        toast(tr("pwa_notif_denied", "การแจ้งเตือนถูกปิดไว้ เปิดใหม่ได้ในการตั้งค่าของเบราว์เซอร์/ระบบ"), "warning", 5000);
      }
      return permission;
    } catch (err) {
      console.warn("Failed to request notification permission:", err);
      return "denied";
    }
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(base64);
    const output = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
    return output;
  }

  async function subscribeUserToPush() {
    if (!("serviceWorker" in navigator) || !isLoggedIn()) return;
    if (oneSignalAppId && !oneSignalReady) return;

    try {
      const reg = await navigator.serviceWorker.ready;
      let subscription = null;

      if ("pushManager" in reg) {
        subscription = await reg.pushManager.getSubscription();
        const vapidKey = (typeof CONFIG !== "undefined" && CONFIG.VAPID_PUBLIC_KEY) || null;
        if (!subscription && vapidKey) {
          try {
            subscription = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(vapidKey)
            });
          } catch (subErr) {
            console.log("[PWA] PushManager subscribe note:", subErr.message);
          }
        }
      }

      if (typeof API !== "undefined" && API.savePushToken) {
        const user = (typeof Auth !== "undefined" && Auth.getUser()) || {};
        const oneSignalSubId = (oneSignalReady && window.OneSignal && window.OneSignal.User && window.OneSignal.User.PushSubscription)
          ? (window.OneSignal.User.PushSubscription.id || "")
          : "";
        const subPayload = subscription
          ? JSON.stringify(subscription)
          : (oneSignalSubId ? ("ONESIGNAL:" + oneSignalSubId) : "DEVICE_ALLOWED");
        const cacheKey = (user.employeeId || "") + "|" + subPayload;
        if (lastSavedSubPayload === cacheKey) return;
        const syncedKey = "pwa_push_synced_" + (user.employeeId || "");
        try {
          if (sessionStorage.getItem(syncedKey) === subPayload) {
            lastSavedSubPayload = cacheKey;
            return;
          }
        } catch (e) {}
        lastSavedSubPayload = cacheKey;
        const saveRes = await API.savePushToken({
          empId: user.employeeId || "GUEST",
          name: user.name || "Anonymous",
          subscription: subPayload,
          userAgent: navigator.userAgent
        });
        if (saveRes && saveRes.success) {
          try { sessionStorage.setItem(syncedKey, subPayload); } catch (e) {}
        }
      }
    } catch (err) {
      console.log("[PWA] Push subscription info logged:", err.message);
    }
  }

  async function showSystemNotification(title, body, url, tag) {
    if (!isNotificationSupported() || Notification.permission !== "granted") return;

    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, {
        body: body || "",
        icon: "./assets/icons/icon-192.png",
        badge: "./assets/icons/favicon-32.png",
        tag: tag || "emp-portal-news",
        vibrate: [100, 50, 100],
        data: { url: url || "./index.html" }
      });
    } catch (err) {
      console.warn("Could not show notification:", err);
    }
  }

  function setupNotificationButton() {
    if (!isNotificationSupported()) return;

    const navUser = document.getElementById("navUser");
    if (!navUser || document.getElementById("btnNotificationNav")) return;

    const btn = document.createElement("button");
    btn.id = "btnNotificationNav";
    btn.className = "btn-notification-nav";
    btn.type = "button";
    btn.setAttribute("aria-label", "การแจ้งเตือนข่าวสาร");
    navUser.parentNode.insertBefore(btn, navUser);
    updateNotificationButtonUI(Notification.permission);

    btn.addEventListener("click", async () => {
      const perm = Notification.permission;
      if (perm === "granted") {
        toast(tr("pwa_notif_already", "🔔 เปิดรับแจ้งเตือนอยู่แล้ว จะแจ้งเมื่อมีข่าวใหม่"), "info", 3500);
      } else if (perm === "denied") {
        toast(tr("pwa_notif_denied", "การแจ้งเตือนถูกปิดไว้ กรุณาเปิดในการตั้งค่าของเบราว์เซอร์/แอปบนเครื่อง"), "warning", 5000);
      } else {
        await requestNotificationPermission();
      }
    });

    window.addEventListener("langchange", () => {
      updateNotificationButtonUI(Notification.permission);
    });
  }

  function updateNotificationButtonUI(permission) {
    const btn = document.getElementById("btnNotificationNav");
    if (!btn) return;

    if (permission === "granted") {
      btn.innerHTML = '<span>🔔</span><span class="notification-status-dot active"></span>';
      btn.title = tr("pwa_notif_btn_granted", "เปิดรับแจ้งเตือนข่าวใหม่อยู่");
    } else {
      btn.innerHTML = '<span>🔕</span><span class="notification-status-dot"></span>';
      btn.title = permission === "denied"
        ? tr("pwa_notif_btn_denied", "การแจ้งเตือนถูกปิดไว้ในตั้งค่าเครื่อง")
        : tr("pwa_notif_btn_default", "กดเพื่อเปิดรับแจ้งเตือนข่าวใหม่");
    }
  }

  function announceNews(fresh) {
    const pickTitle = (n) => (typeof I18n !== "undefined" ? I18n.pick(n, "title", "titleMy") : n.title);
    const single = fresh.length === 1;
    const title = single ? tr("pwa_notif_title_single", "📢 ข่าวใหม่") : tr("pwa_notif_title_multi", "📢 มีข่าวใหม่ " + fresh.length + " รายการ", { n: fresh.length });
    const body = single
      ? pickTitle(fresh[0])
      : fresh.slice(0, 3).map((n) => "• " + pickTitle(n)).join("\n");
    const url = single ? "./index.html?newsId=" + encodeURIComponent(fresh[0].id) : "./index.html";

    if (document.visibilityState === "visible") {
      toast(single ? title + ": " + pickTitle(fresh[0]) : title, "info", 6000);
    } else if (!oneSignalReady) {
      showSystemNotification(title, body, url, "emp-portal-news");
    }
  }

  async function checkNewNewsAndNotify(force = false) {
    if (!isNotificationSupported() || Notification.permission !== "granted") return;
    if (typeof API === "undefined") return;
    const now = Date.now();
    if (!force && (now - lastNewsCheckAt) < NEWS_CHECK_COOLDOWN_MS) return;
    lastNewsCheckAt = now;

    try {
      const res = await API.get("getNews");
      if (!res || !res.success || !Array.isArray(res.data)) return;

      const ids = res.data.map((n) => String(n.id));
      let seen = null;
      try { seen = JSON.parse(localStorage.getItem(KEYS.seenNews) || "null"); } catch (e) {}
      if (!Array.isArray(seen)) {
        try { localStorage.setItem(KEYS.seenNews, JSON.stringify(ids.slice(0, 200))); } catch (e) {}
        return;
      }

      const fresh = res.data.filter((n) => seen.indexOf(String(n.id)) === -1);
      const merged = ids.concat(seen).filter((v, i, a) => a.indexOf(v) === i).slice(0, 200);
      try { localStorage.setItem(KEYS.seenNews, JSON.stringify(merged)); } catch (e) {}

      if (fresh.length > 0) announceNews(fresh);
    } catch (e) {
    }
  }

  function startNewsWatcher() {
    if (isLoginPage) return;
    setTimeout(() => checkNewNewsAndNotify(), 2500);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") checkNewNewsAndNotify();
    });
    setInterval(() => checkNewNewsAndNotify(true), NEWS_POLL_MS);
  }

  setupInstallListeners();

  return {
    init,
    promptInstall,
    isStandalone: () => isStandalone,
    isNotificationSupported,
    getNotificationPermission,
    requestNotificationPermission,
    sendLocalTestNotification: (title, body, url) => showSystemNotification(title, body, url),
    checkNewNewsAndNotify
  };
})();

window.PWA = PWA;

document.addEventListener("DOMContentLoaded", () => {
  PWA.init();
});