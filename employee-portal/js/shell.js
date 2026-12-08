(function () {
  "use strict";
  const getAuth = () => (typeof Auth !== "undefined" ? Auth : null);
  const getPWA = () => (typeof PWA !== "undefined" ? PWA : null);
  const tr = (k, fb) => (typeof I18n !== "undefined" ? I18n.t(k) : fb);
  const NAV_ITEMS = [
    { href: "index.html",   labelKey: "nav_news",    shortKey: "nav_news_short",    label: "ข่าวสารและประกาศ",        short: "หน้าหลัก",  icon: "home" },
    { href: "apps.html",    labelKey: "nav_apps",    shortKey: "nav_apps_short",    label: "ระบบและแอปพลิเคชัน",      short: "ระบบงาน",  icon: "grid" },
    { href: "contact.html", labelKey: "nav_contact", shortKey: "nav_contact_short", label: "ติดต่อสอบถาม/แจ้งปัญหา", short: "แจ้งปัญหา", icon: "chat" }
  ];
  const ADMIN_ITEM = { href: "admin.html", labelKey: "nav_admin", shortKey: "nav_admin_short", label: "แผงควบคุมแอดมิน", short: "แอดมิน", icon: "settings" };

  const EXTRA_ITEMS = [
    {
      hrefKey: "nav_regulations_url",
      href: "https://online.fliphtml5.com/ujfvl/bwt-regulations/#p=1",
      labelKey: "nav_regulations",
      label: "ข้อบังคับเกี่ยวกับการทำงาน",
      icon: "book",
      external: true
    }
  ];

  const svg = (p) => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + "</svg>";
  const ICONS = {
    home: svg('<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>'),
    grid: svg('<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>'),
    chat: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
    settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
    file: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/>'),
    book: svg('<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>'),
    menu: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    install: svg('<path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M5 21h14"/>'),
    logout: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>')
  };
  const icon = (k) => ICONS[k] || ICONS.grid;
  const esc = (s) => (typeof Utils !== "undefined" && Utils.escapeHtml)
    ? Utils.escapeHtml(s)
    : String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const mqMobile = window.matchMedia("(max-width: 767px)");
  const mqTablet = window.matchMedia("(min-width: 768px) and (max-width: 1024px)");
  const COLLAPSE_KEY = "emp_sidebar_collapsed";

  function init() {
    const navbar = document.querySelector(".navbar");
    if (!navbar || document.body.classList.contains("has-shell")) return;

    const A = getAuth();
    const P = getPWA();

    const rawPage = (location.pathname.split("/").pop() || "").toLowerCase();
    const page = !rawPage ? "index.html" : (rawPage.includes(".") ? rawPage : rawPage + ".html");
    const user = (A && A.getUser && A.getUser()) || null;
    const isAdmin = Boolean(A && A.isAdmin && A.isAdmin());
    const items = NAV_ITEMS.concat(isAdmin ? [ADMIN_ITEM] : []);
    const isActive = (it) => !it.external && String(it.href).toLowerCase() === page;
    const current = items.find(isActive);

    document.body.classList.add("has-shell");

    const container = navbar.querySelector(".nav-container");
    const brand = navbar.querySelector(".brand");
    let headerTitleEl = null;
    if (container && brand) {
      headerTitleEl = document.createElement("div");
      headerTitleEl.className = "header-title";
      headerTitleEl.textContent = current ? tr(current.labelKey, current.label) : "Employee Portal";
      brand.after(headerTitleEl);
    }

    const safeUrl = (u) => (typeof Utils !== "undefined" && Utils.safeUrl) ? Utils.safeUrl(u) : u;
    const resolveHref = (it) => {
      if (!it.hrefKey) return it.href;
      const raw = tr(it.hrefKey, it.href);
      const val = (raw && raw !== it.hrefKey) ? String(raw).trim() : "";
      return safeUrl(val || it.href);
    };

    const linkHtml = (it) => {
      const lbl = tr(it.labelKey, it.label);
      const href = resolveHref(it);
      const hrefAttrs = it.hrefKey
        ? ' data-i18n-href="' + esc(it.hrefKey) + '" data-i18n-href-fallback="' + esc(it.href) + '"'
        : "";
      return '<li><a class="sb-link' + (isActive(it) ? " active" : "") + '" href="' + esc(href) + '"' + hrefAttrs + ' data-i18n-title="' + esc(it.labelKey) + '" title="' + esc(lbl) + '"' +
      (isActive(it) ? ' aria-current="page"' : "") + (it.external ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" +
      icon(it.icon) + '<span class="sb-label" data-i18n="' + esc(it.labelKey) + '">' + esc(lbl) + "</span></a></li>";
    };

    const showInstall = !(P && P.isStandalone && P.isStandalone());
    const userHtml = user
      ? '<div class="sb-user"><div class="avatar">' + esc((user.name || "U").charAt(0).toUpperCase()) + "</div>" +
        '<div class="sb-user-info"><span class="sb-user-name">' + esc(user.name) + "</span>" +
        '<span class="sb-user-role">' + esc(user.position || user.role || tr("role_employee", "Employee")) + (user.department ? " · " + esc(user.department) : "") + "</span></div></div>" +
        '<button type="button" class="sb-link" data-act="logout" data-i18n-title="nav_logout" title="' + esc(tr("nav_logout", "ออกจากระบบ")) + '">' + icon("logout") + '<span class="sb-label" data-i18n="nav_logout">' + esc(tr("nav_logout", "ออกจากระบบ")) + "</span></button>"
      : '<a class="sb-link" href="login.html" data-i18n-title="nav_login" title="' + esc(tr("nav_login", "เข้าสู่ระบบ")) + '">' + icon("logout") + '<span class="sb-label" data-i18n="nav_login">' + esc(tr("nav_login", "เข้าสู่ระบบ")) + "</span></a>";

    const aside = document.createElement("aside");
    aside.className = "app-sidebar";
    aside.id = "appSidebar";
    aside.setAttribute("aria-label", tr("nav_aria_main", "เมนูหลัก"));
    aside.innerHTML =
      '<a class="sb-brand" href="index.html"><img src="assets/icons/app-icon.png" alt=""><span class="sb-brand-text">Employee Portal</span></a>' +
      '<ul class="sb-nav">' + items.map(linkHtml).join("") + EXTRA_ITEMS.map(linkHtml).join("") +
      '<li><button type="button" class="sb-link" data-act="guide" data-i18n-title="nav_guide" title="' + esc(tr("nav_guide", "คู่มือการใช้งานและข้อปฏิบัติ")) + '">' + icon("file") + '<span class="sb-label" data-i18n="nav_guide">' + esc(tr("nav_guide", "คู่มือการใช้งานและข้อปฏิบัติ")) + "</span></button></li>" +
      (showInstall ? '<li><button type="button" class="sb-link" data-act="install" data-i18n-title="nav_install_pwa_full" title="' + esc(tr("nav_install_pwa_full", "ติดตั้งแอปบนเครื่อง")) + '">' + icon("install") + '<span class="sb-label" data-i18n="nav_install_pwa_full">' + esc(tr("nav_install_pwa_full", "ติดตั้งแอปบนเครื่อง")) + "</span></button></li>" : "") +
      "</ul>" +
      '<div class="sb-foot">' + userHtml + "</div>";

    const scrim = document.createElement("div");
    scrim.className = "app-scrim";
    const bottom = document.createElement("nav");
    bottom.className = "bottom-nav";
    bottom.setAttribute("aria-label", tr("nav_aria_quick", "เมนูด่วน"));
    bottom.innerHTML =
      items.map((it) =>
        '<a class="bn-item' + (isActive(it) ? " active" : "") + '" href="' + esc(it.href) + '"' + (isActive(it) ? ' aria-current="page"' : "") + ">" +
        icon(it.icon) + '<span data-i18n="' + esc(it.shortKey) + '">' + esc(tr(it.shortKey, it.short)) + "</span></a>").join("") +
      '<button type="button" class="bn-item" data-act="menu" aria-controls="appSidebar" aria-expanded="false">' + icon("menu") + '<span data-i18n="nav_menu">' + esc(tr("nav_menu", "เมนู")) + "</span></button>";

    document.body.append(aside, scrim, bottom);

    window.addEventListener("langchange", () => {
      if (headerTitleEl) {
        headerTitleEl.textContent = current ? tr(current.labelKey, current.label) : "Employee Portal";
      }
      aside.setAttribute("aria-label", tr("nav_aria_main", "เมนูหลัก"));
      bottom.setAttribute("aria-label", tr("nav_aria_quick", "เมนูด่วน"));
      if (typeof I18n !== "undefined") {
        I18n.apply(aside);
        I18n.apply(bottom);
      }
    });

    const toggleBtn = document.getElementById("mobileToggle");
    if (toggleBtn) { toggleBtn.setAttribute("aria-controls", "appSidebar"); toggleBtn.setAttribute("aria-expanded", "false"); }
    function setCollapsed(on, save) {
      document.body.classList.toggle("sb-collapsed", on);
      if (toggleBtn) toggleBtn.setAttribute("aria-expanded", String(!on));
      if (save) { try { localStorage.setItem(COLLAPSE_KEY, on ? "1" : "0"); } catch (e) {} }
    }
    try { if (localStorage.getItem(COLLAPSE_KEY) === "1") setCollapsed(true, false); } catch (e) {}

    function setOpen(open) {
      const cls = mqMobile.matches ? "open" : (mqTablet.matches ? "expanded" : null);
      aside.classList.remove("open", "expanded");
      if (cls && open) aside.classList.add(cls);
      const active = Boolean(cls && open);
      scrim.classList.toggle("show", active);
      document.body.style.overflow = (active && mqMobile.matches) ? "hidden" : "";
      [toggleBtn, bottom.querySelector('[data-act="menu"]')].forEach((b) => b && b.setAttribute("aria-expanded", String(active)));
    }
    const isOpen = () => aside.classList.contains("open") || aside.classList.contains("expanded");
    const toggle = () => {
      if (!mqMobile.matches && !mqTablet.matches) { setCollapsed(!document.body.classList.contains("sb-collapsed"), true); return; }
      setOpen(!isOpen());
    };

    if (toggleBtn) toggleBtn.addEventListener("click", (e) => { e.stopPropagation(); toggle(); });
    bottom.querySelector('[data-act="menu"]').addEventListener("click", toggle);
    scrim.addEventListener("click", () => setOpen(false));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
    [mqMobile, mqTablet].forEach((mq) => (mq.addEventListener ? mq.addEventListener("change", () => setOpen(false)) : mq.addListener(() => setOpen(false))));

    aside.addEventListener("click", (e) => {
      const link = e.target.closest("a.sb-link");
      if (link) { setOpen(false); return; }
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      setOpen(false);
      const authNow = getAuth();
      const pwaNow = getPWA();
      if (btn.dataset.act === "guide" && typeof Onboarding !== "undefined") Onboarding.openGuide(false);
      if (btn.dataset.act === "logout" && authNow) authNow.logout();
      if (btn.dataset.act === "install" && pwaNow) pwaNow.promptInstall();
    });

    mountGuideShortcuts(container);
    labelTables();
  }

  function mountGuideShortcuts(navContainer) {
    const openFn = () => {
      if (typeof Onboarding !== "undefined" && Onboarding.openGuide) {
        Onboarding.openGuide(false);
      }
    };

    if (navContainer && !document.getElementById("btnGuideNav")) {
      const btn = document.createElement("button");
      btn.id = "btnGuideNav";
      btn.type = "button";
      btn.className = "btn-notification-nav btn-guide-nav";
      btn.setAttribute("data-i18n-title", "nav_guide");
      btn.setAttribute("data-i18n-aria", "nav_guide");
      btn.title = tr("nav_guide", "คู่มือการใช้งานและข้อปฏิบัติ");
      btn.setAttribute("aria-label", tr("nav_guide", "คู่มือการใช้งานและข้อปฏิบัติ"));
      btn.innerHTML = icon("book");
      const notifBtn = document.getElementById("btnNotificationNav");
      const navUser = document.getElementById("navUser");
      const target = notifBtn || navUser;
      if (target && target.parentNode === navContainer) {
        navContainer.insertBefore(btn, target);
      } else {
        navContainer.appendChild(btn);
      }
      btn.addEventListener("click", openFn);
    }

    const footerWrap = document.querySelector(".footer .nav-container") || document.querySelector(".footer");
    if (footerWrap && !document.getElementById("btnGuideFooter")) {
      const fBtn = document.createElement("button");
      fBtn.id = "btnGuideFooter";
      fBtn.type = "button";
      fBtn.className = "footer-guide-link";
      fBtn.innerHTML = '📖 <span data-i18n="nav_guide">' + esc(tr("nav_guide", "คู่มือการใช้งานและข้อปฏิบัติ")) + "</span>";
      fBtn.addEventListener("click", openFn);
      footerWrap.appendChild(fBtn);
    }
  }

  function labelTables() {
    document.querySelectorAll("table.data-table").forEach((table) => {
      const body = table.tBodies[0];
      if (!body) return;
      const apply = () => {
        const heads = Array.from(table.querySelectorAll("thead th")).map((th) => th.textContent.trim());
        body.querySelectorAll(":scope > tr").forEach((tr) => {
          if (tr.children.length !== heads.length) return;
          Array.from(tr.children).forEach((td, i) => td.setAttribute("data-label", heads[i]));
        });
      };
      apply();
      new MutationObserver(apply).observe(body, { childList: true });
      window.addEventListener("langchange", () => setTimeout(apply, 0));
    });
  }

  function setFooterYear() {
    const y = new Date().getFullYear();
    document.querySelectorAll(".footer p").forEach((p) => {
      p.textContent = p.textContent.replace(/\u00A9\s*\d{4}/, "\u00A9 " + y);
    });
  }

  function boot() { init(); setFooterYear(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();