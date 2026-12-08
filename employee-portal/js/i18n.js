const I18n = (function () {
  "use strict";

  const STORAGE_KEY = "emp_portal_lang";
  const SUPPORTED = ["th", "my"];

  function getLang() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && SUPPORTED.indexOf(saved) !== -1) return saved;
    } catch (e) {}
    return "th";
  }

  function dict(lang) {
    const target = lang || getLang();
    if (target === "my" && typeof window.LANG_MY === "object") return window.LANG_MY;
    return (typeof window.LANG_TH === "object" && window.LANG_TH) || {};
  }

  function t(key, vars) {
    const current = dict(getLang());
    const fallback = (typeof window.LANG_TH === "object" && window.LANG_TH) || {};
    let val = current[key] !== undefined ? current[key] : fallback[key];
    if (val === undefined) return key;
    if (Array.isArray(val) || typeof val === "number") return val;
    let str = String(val);
    if (vars && typeof vars === "object") {
      Object.keys(vars).forEach((k) => {
        str = str.replace(new RegExp("\\{" + k + "\\}", "g"), String(vars[k]));
      });
    }
    return str;
  }

  function pick(obj, thKey, myKey) {
    if (!obj || typeof obj !== "object") return "";
    const thVal = obj[thKey] != null ? String(obj[thKey]).trim() : "";
    const myVal = obj[myKey] != null ? String(obj[myKey]).trim() : "";
    if (getLang() === "my") {
      return myVal || thVal;
    }
    return thVal || myVal;
  }

  function tCategory(cat) {
    const raw = String(cat || "General").trim();
    const keyMap = {
      "ALL": "cat_all",
      "ANNOUNCEMENT": "cat_announcement",
      "ACTIVITY": "cat_activity",
      "PRODUCTION": "cat_production",
      "HR": "cat_hr",
      "GENERAL": "cat_general",
      "DASHBOARD": "cat_dashboard",
      "FINANCE": "cat_finance",
      "QUALITY": "cat_quality",
      "EXTERNAL LINK": "cat_external_link"
    };
    const key = keyMap[raw.toUpperCase()];
    return key ? t(key) : raw;
  }

  function apply(root) {
    const scope = root || document;
    const lang = getLang();
    document.documentElement.setAttribute("lang", lang);

    const titleKey = document.documentElement.getAttribute("data-page-title-i18n") ||
      (document.body && document.body.getAttribute("data-page-title-i18n"));
    if (titleKey) {
      document.title = t(titleKey);
    }

    scope.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (key) el.textContent = t(key);
    });

    scope.querySelectorAll("[data-i18n-html]").forEach((el) => {
      const key = el.getAttribute("data-i18n-html");
      if (key) el.innerHTML = t(key);
    });

    scope.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const key = el.getAttribute("data-i18n-placeholder");
      if (key) el.setAttribute("placeholder", t(key));
    });

    scope.querySelectorAll("[data-i18n-title]").forEach((el) => {
      const key = el.getAttribute("data-i18n-title");
      if (key) el.setAttribute("title", t(key));
    });

    scope.querySelectorAll("[data-i18n-aria]").forEach((el) => {
      const key = el.getAttribute("data-i18n-aria");
      if (key) el.setAttribute("aria-label", t(key));
    });

    scope.querySelectorAll("[data-i18n-href]").forEach((el) => {
      const key = el.getAttribute("data-i18n-href");
      if (!key) return;
      const raw = t(key);
      const val = (raw && raw !== key) ? String(raw).trim() : "";
      const fallback = el.getAttribute("data-i18n-href-fallback") || "#";
      const target = val || fallback;
      const safe = (typeof Utils !== "undefined" && Utils.safeUrl) ? Utils.safeUrl(target) : target;
      el.setAttribute("href", safe);
    });

    updateSwitcherUI();
  }

  function buildSwitcherElement() {
    const wrap = document.createElement("div");
    wrap.id = "langSwitcher";
    wrap.className = "lang-switcher";
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", t("lang_switch_title"));
    wrap.title = t("lang_switch_title");
    wrap.innerHTML =
      '<button type="button" class="lang-btn" data-lang="th" aria-pressed="false">' +
        '<span class="lang-flag" aria-hidden="true">🇹🇭</span>' +
        '<span class="lang-text">ไทย</span>' +
      "</button>" +
      '<button type="button" class="lang-btn" data-lang="my" aria-pressed="false">' +
        '<span class="lang-flag" aria-hidden="true">🇲🇲</span>' +
        '<span class="lang-text">မြန်မာ</span>' +
      "</button>";

    wrap.addEventListener("click", (e) => {
      const btn = e.target.closest(".lang-btn[data-lang]");
      if (!btn) return;
      const next = btn.getAttribute("data-lang");
      if (next && next !== getLang()) {
        setLang(next);
      }
    });

    return wrap;
  }

  function updateSwitcherUI() {
    const lang = getLang();
    document.querySelectorAll(".lang-switcher").forEach((wrap) => {
      wrap.setAttribute("aria-label", t("lang_switch_title"));
      wrap.title = t("lang_switch_title");
      wrap.querySelectorAll(".lang-btn[data-lang]").forEach((btn) => {
        const active = btn.getAttribute("data-lang") === lang;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
    });
  }

  function mountSwitcher() {
    if (document.getElementById("langSwitcher")) {
      updateSwitcherUI();
      return;
    }

    const loginMount = document.getElementById("loginLangMount");
    if (loginMount) {
      loginMount.appendChild(buildSwitcherElement());
      updateSwitcherUI();
      return;
    }

    const navContainer = document.querySelector(".navbar .nav-container");
    if (navContainer) {
      const sw = buildSwitcherElement();
      const notifBtn = document.getElementById("btnNotificationNav");
      const navUser = document.getElementById("navUser");
      const target = notifBtn || navUser;
      if (target && target.parentNode === navContainer) {
        navContainer.insertBefore(sw, target);
      } else {
        navContainer.appendChild(sw);
      }
      updateSwitcherUI();
    }
  }

  function setLang(lang) {
    const next = SUPPORTED.indexOf(lang) !== -1 ? lang : "th";
    try { localStorage.setItem(STORAGE_KEY, next); } catch (e) {}
    apply(document);
    try {
      window.dispatchEvent(new CustomEvent("langchange", { detail: { lang: next } }));
    } catch (e) {}
    return next;
  }

  function init() {
    document.documentElement.setAttribute("lang", getLang());
    const run = () => {
      mountSwitcher();
      apply(document);
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", run);
    } else {
      run();
    }
  }

  init();

  return {
    getLang,
    setLang,
    t,
    pick,
    tCategory,
    apply,
    mountSwitcher
  };
})();

if (typeof window !== "undefined") {
  window.I18n = I18n;
}
