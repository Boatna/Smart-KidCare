const Onboarding = (function () {
  "use strict";

  const MODAL_ID = "onboardingGuideModal";
  let activeTab = "user";
  let hasUserSelectedTab = false;
  let isConsentMode = false;
  let modalInitialized = false;

  const tr = (k, fb, vars) => {
    if (typeof I18n === "undefined") return fb;
    const val = I18n.t(k, vars);
    return val === k ? fb : val;
  };

  const esc = (s) => (typeof Utils !== "undefined" && Utils.escapeHtml)
    ? Utils.escapeHtml(s)
    : String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function isAdminUser() {
    return typeof Auth !== "undefined" && Boolean(Auth.isAdmin && Auth.isAdmin());
  }

  function isAdminPage() {
    return /(?:^|\/)admin(?:\.html)?$/i.test(window.location.pathname || "");
  }

  function getCurrentLang() {
    return (typeof I18n !== "undefined" && I18n.getLang) ? I18n.getLang() : "th";
  }

  function renderList(items) {
    if (!Array.isArray(items)) return "";
    return '<ul class="guide-list">' + items.map((item) => "<li>" + esc(item) + "</li>").join("") + "</ul>";
  }

  function getTabsForRole(isAdmin) {
    const tabs = [
      {
        id: "user",
        group: "user",
        label: tr("guide_tab_user", "👤 คู่มือพนักงานทั่วไป")
      },
      {
        id: "rules",
        group: "user",
        label: isAdmin
          ? tr("guide_tab_user_rules", "⚖️ ข้อปฏิบัติ (พนักงาน)")
          : tr("guide_tab_rules", "⚖️ ข้อปฏิบัติและข้อห้าม")
      }
    ];

    if (isAdmin) {
      tabs.push(
        {
          id: "admin",
          group: "admin",
          label: tr("guide_tab_admin", "🛠️ คู่มือแอดมิน (Admin)")
        },
        {
          id: "admin_rules",
          group: "admin",
          label: tr("guide_tab_admin_rules", "🛡️ ข้อปฏิบัติและข้อห้าม (Admin)")
        }
      );
    }

    return tabs;
  }

  function buildUserPane() {
    return `
      <div class="guide-tab-pane ${activeTab === "user" ? "active" : ""}" role="tabpanel" data-guide-pane="user">
        <p class="guide-intro">${esc(tr("guide_user_intro", ""))}</p>
        <div class="guide-section-card">
          <h4>${esc(tr("guide_user_s1_title", ""))}</h4>
          ${renderList(tr("guide_user_s1_items", []))}
        </div>
        <div class="guide-section-card">
          <h4>${esc(tr("guide_user_s2_title", ""))}</h4>
          ${renderList(tr("guide_user_s2_items", []))}
        </div>
        <div class="guide-section-card">
          <h4>${esc(tr("guide_user_s3_title", ""))}</h4>
          ${renderList(tr("guide_user_s3_items", []))}
        </div>
      </div>
    `;
  }

  function buildUserRulesPane() {
    return `
      <div class="guide-tab-pane ${activeTab === "rules" ? "active" : ""}" role="tabpanel" data-guide-pane="rules">
        <div class="guide-rules-grid">
          <div class="guide-rule-box guide-rule-do">
            <h4>${esc(tr("guide_rules_user_do_title", ""))}</h4>
            ${renderList(tr("guide_rules_user_do", []))}
          </div>
          <div class="guide-rule-box guide-rule-dont">
            <h4>${esc(tr("guide_rules_user_dont_title", ""))}</h4>
            ${renderList(tr("guide_rules_user_dont", []))}
          </div>
        </div>
      </div>
    `;
  }

  function buildAdminPane() {
    return `
      <div class="guide-tab-pane ${activeTab === "admin" ? "active" : ""}" role="tabpanel" data-guide-pane="admin">
        <p class="guide-intro">${esc(tr("guide_admin_intro", ""))}</p>
        <div class="guide-section-card guide-section-card-admin">
          <h4>${esc(tr("guide_admin_s1_title", ""))}</h4>
          ${renderList(tr("guide_admin_s1_items", []))}
        </div>
        <div class="guide-section-card guide-section-card-admin">
          <h4>${esc(tr("guide_admin_s2_title", ""))}</h4>
          ${renderList(tr("guide_admin_s2_items", []))}
        </div>
        <div class="guide-section-card guide-section-card-admin">
          <h4>${esc(tr("guide_admin_s3_title", ""))}</h4>
          ${renderList(tr("guide_admin_s3_items", []))}
        </div>
      </div>
    `;
  }

  function buildAdminRulesPane() {
    return `
      <div class="guide-tab-pane ${activeTab === "admin_rules" ? "active" : ""}" role="tabpanel" data-guide-pane="admin_rules">
        <p class="guide-intro">${esc(tr("guide_admin_rules_intro", ""))}</p>
        <div class="guide-rules-grid">
          <div class="guide-rule-box guide-rule-do">
            <h4>${esc(tr("guide_rules_admin_do_title", ""))}</h4>
            ${renderList(tr("guide_rules_admin_do", []))}
          </div>
          <div class="guide-rule-box guide-rule-dont">
            <h4>${esc(tr("guide_rules_admin_dont_title", ""))}</h4>
            ${renderList(tr("guide_rules_admin_dont", []))}
          </div>
        </div>
      </div>
    `;
  }

  function buildLangSwitcherHtml() {
    const lang = getCurrentLang();
    const label = tr("lang_switch_title", "เปลี่ยนภาษา / ဘာသာစကားပြောင်းရန်");
    return `
      <div class="lang-switcher guide-lang-switcher" role="group" aria-label="${esc(label)}" title="${esc(label)}">
        <button type="button" class="lang-btn ${lang === "th" ? "active" : ""}" data-lang="th" aria-pressed="${lang === "th" ? "true" : "false"}">
          <span class="lang-flag" aria-hidden="true">🇹🇭</span>
          <span class="lang-text">ไทย</span>
        </button>
        <button type="button" class="lang-btn ${lang === "my" ? "active" : ""}" data-lang="my" aria-pressed="${lang === "my" ? "true" : "false"}">
          <span class="lang-flag" aria-hidden="true">🇲🇲</span>
          <span class="lang-text">မြန်မာ</span>
        </button>
      </div>
    `;
  }

  function renderModalContent(modal, preserveChecked) {
    const prevContent = modal.querySelector(".guide-modal-content");
    const prevContentScroll = prevContent ? prevContent.scrollTop : 0;
    const prevBody = modal.querySelector(".modal-body");
    const prevBodyScroll = prevBody ? prevBody.scrollTop : 0;

    const isAdmin = isAdminUser();
    const user = typeof Auth !== "undefined" ? Auth.getUser() : null;
    const tabs = getTabsForRole(isAdmin);
    if (!tabs.some((t) => t.id === activeTab)) {
      activeTab = "user";
    }

    const roleBadgeText = isAdmin
      ? tr("guide_role_badge_admin", "🛠️ ผู้ดูแลระบบ (Admin)")
      : tr("guide_role_badge_user", "👤 สำหรับพนักงานทั่วไป");

    const subtitle = isConsentMode
      ? tr("guide_modal_subtitle_consent", "กรุณาอ่านรายละเอียดก่อนเริ่มใช้งานครั้งแรก (กดยืนยันเพียง 1 ครั้งต่อบัญชี)")
      : (isAdmin
          ? tr("guide_modal_subtitle_admin", "คู่มือการจัดการระบบ ข้อปฏิบัติ และข้อห้ามสำหรับผู้ดูแลระบบ (Admin) และพนักงาน")
          : tr("guide_modal_subtitle_user", "สรุปวิธีใช้งานระบบ ข้อปฏิบัติ และข้อห้ามสำหรับพนักงานทั่วไป"));

    const acceptedBanner = (!isConsentMode && user && user.termsAccepted)
      ? '<div class="guide-accepted-banner">' + esc(tr("guide_consent_already", "✅ คุณได้กดรับทราบและยินยอมแล้วเมื่อ {date}", {
          date: (typeof Utils !== "undefined" && user.termsAcceptedAt) ? Utils.formatDateTime(user.termsAcceptedAt) : "-"
        })) + "</div>"
      : "";

    const tabsHtml = tabs.map((tab) => {
      const isSelected = activeTab === tab.id;
      const roleClass = tab.group === "admin" ? "guide-tab-admin" : "";
      return `<button type="button" role="tab" aria-selected="${isSelected ? "true" : "false"}" class="guide-tab-btn ${roleClass} ${isSelected ? "active" : ""}" data-guide-tab="${esc(tab.id)}">${esc(tab.label)}</button>`;
    }).join("");

    const panesHtml = buildUserPane() + buildUserRulesPane() + (isAdmin ? buildAdminPane() + buildAdminRulesPane() : "");

    const footerHtml = isConsentMode ? `
      <div class="modal-footer guide-consent-footer">
        <label class="guide-consent-check">
          <input type="checkbox" id="guideConsentCheck" ${preserveChecked ? "checked" : ""}>
          <span>${esc(tr("guide_consent_checkbox", "ข้าพเจ้าได้อ่านและเข้าใจคู่มือการใช้งาน ข้อปฏิบัติ และข้อห้ามเรียบร้อยแล้ว"))}</span>
        </label>
        <div class="guide-consent-actions">
          <button type="button" class="btn btn-secondary" id="btnGuideLogout">${esc(tr("guide_consent_logout", "ออกจากระบบ"))}</button>
          <button type="button" class="btn btn-primary" id="btnAcceptTerms">${esc(tr("guide_consent_submit", "ยินยอมและเริ่มใช้งาน"))}</button>
        </div>
      </div>
    ` : `
      <div class="modal-footer">
        <button type="button" class="btn btn-primary" data-dismiss="modal">${esc(tr("btn_close", "ปิดหน้าต่าง"))}</button>
      </div>
    `;

    modal.innerHTML = `
      <div class="modal-content modal-content-lg guide-modal-content">
        <div class="modal-header guide-modal-header">
          <div class="guide-modal-header-main">
            <span class="guide-role-badge ${isAdmin ? "is-admin" : "is-user"}">${esc(roleBadgeText)}</span>
            <h3 class="modal-title" id="guideModalTitle">📖 ${esc(tr("guide_modal_title", "คู่มือการใช้งาน ข้อปฏิบัติ และข้อห้าม"))}</h3>
            <p class="guide-modal-subtitle">${esc(subtitle)}</p>
          </div>
          <div class="guide-header-actions">
            ${buildLangSwitcherHtml()}
            ${isConsentMode ? "" : `<button type="button" class="modal-close" data-dismiss="modal" aria-label="${esc(tr("btn_close", "ปิดหน้าต่าง"))}">✕</button>`}
          </div>
        </div>
        <div class="modal-body">
          ${acceptedBanner}
          <div class="guide-tabs" role="tablist">
            ${tabsHtml}
          </div>
          <div class="guide-tab-body">
            ${panesHtml}
          </div>
        </div>
        ${footerHtml}
      </div>
    `;

    bindModalEvents(modal);

    const nextContent = modal.querySelector(".guide-modal-content");
    if (nextContent && prevContentScroll > 0) {
      nextContent.scrollTop = prevContentScroll;
    }
    const nextBody = modal.querySelector(".modal-body");
    if (nextBody && prevBodyScroll > 0) {
      nextBody.scrollTop = prevBodyScroll;
    }
  }

  function bindModalEvents(modal) {
    modal.querySelectorAll("[data-guide-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.getAttribute("data-guide-tab") || "user";
        hasUserSelectedTab = true;
        modal.querySelectorAll("[data-guide-tab]").forEach((b) => {
          const on = b === btn;
          b.classList.toggle("active", on);
          b.setAttribute("aria-selected", on ? "true" : "false");
        });
        modal.querySelectorAll("[data-guide-pane]").forEach((p) => {
          p.classList.toggle("active", p.getAttribute("data-guide-pane") === activeTab);
        });
        const body = modal.querySelector(".modal-body");
        if (body) body.scrollTop = 0;
      });
    });

    modal.querySelectorAll(".guide-lang-switcher .lang-btn[data-lang]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextLang = btn.getAttribute("data-lang");
        if (nextLang && nextLang !== getCurrentLang() && typeof I18n !== "undefined" && I18n.setLang) {
          I18n.setLang(nextLang);
        }
      });
    });

    modal.querySelectorAll("[data-dismiss='modal']").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!isConsentMode && typeof Utils !== "undefined") Utils.closeModal(MODAL_ID);
      });
    });

    const logoutBtn = document.getElementById("btnGuideLogout");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => {
        if (typeof Auth !== "undefined") Auth.logout();
      });
    }

    const acceptBtn = document.getElementById("btnAcceptTerms");
    const checkEl = document.getElementById("guideConsentCheck");
    if (acceptBtn && checkEl) {
      acceptBtn.addEventListener("click", async () => {
        if (!checkEl.checked) {
          if (typeof Utils !== "undefined") {
            Utils.showToast(tr("guide_consent_warn", "กรุณาติ๊กช่องรับทราบและยินยอมก่อนเริ่มใช้งาน"), "warning");
          }
          const checkWrap = checkEl.closest(".guide-consent-check");
          if (checkWrap) {
            checkWrap.classList.remove("shake");
            void checkWrap.offsetWidth;
            checkWrap.classList.add("shake");
          }
          checkEl.focus();
          return;
        }

        acceptBtn.disabled = true;
        acceptBtn.innerHTML = '<span class="spinner" style="width: 16px; height: 16px; border-width: 2px;"></span> ' + esc(tr("guide_consent_saving", "กำลังบันทึก..."));
        try {
          const res = await API.post("acceptTerms", {});
          if (res && res.success) {
            if (typeof Auth !== "undefined" && Auth.updateSession) {
              Auth.updateSession({
                termsAccepted: true,
                termsAcceptedAt: res.termsAcceptedAt || ""
              });
            }
            isConsentMode = false;
            delete modal.dataset.locked;
            if (typeof Utils !== "undefined") {
              Utils.closeModal(MODAL_ID);
              Utils.showToast(tr("guide_consent_success", "บันทึกการยินยอมเรียบร้อยแล้ว ยินดีต้อนรับเข้าสู่ระบบ"), "success");
            }
          } else {
            if (typeof Utils !== "undefined") {
              Utils.showToast((res && res.message) || tr("error_connect", "เกิดข้อผิดพลาดในการเชื่อมต่อ"), "danger");
            }
            acceptBtn.disabled = false;
            acceptBtn.textContent = tr("guide_consent_submit", "ยินยอมและเริ่มใช้งาน");
          }
        } catch (err) {
          if (typeof Utils !== "undefined") {
            Utils.showToast(tr("error_connect", "เกิดข้อผิดพลาดในการเชื่อมต่อ"), "danger");
          }
          acceptBtn.disabled = false;
          acceptBtn.textContent = tr("guide_consent_submit", "ยินยอมและเริ่มใช้งาน");
        }
      });
    }
  }

  function ensureModal() {
    let modal = document.getElementById(MODAL_ID);
    if (!modal) {
      modal = document.createElement("div");
      modal.id = MODAL_ID;
      modal.className = "modal-backdrop";
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      modal.setAttribute("aria-labelledby", "guideModalTitle");
      document.body.appendChild(modal);
    }
    if (!modalInitialized) {
      modalInitialized = true;
      modal.addEventListener("click", (e) => {
        if (e.target === modal && modal.dataset.locked !== "true" && typeof Utils !== "undefined") {
          Utils.closeModal(MODAL_ID);
        }
      });
      if (!document.body.dataset.modalEscBound) {
        document.body.dataset.modalEscBound = "1";
        document.addEventListener("keydown", (e) => {
          if (e.key !== "Escape") return;
          const openModals = document.querySelectorAll(".modal-backdrop.show");
          if (openModals.length > 0) {
            const top = openModals[openModals.length - 1];
            if (top.dataset.locked === "true") return;
            if (typeof Utils !== "undefined") Utils.closeModal(top.id);
          }
        });
      }
      window.addEventListener("langchange", () => {
        const m = document.getElementById(MODAL_ID);
        if (m && m.classList.contains("show")) {
          const check = document.getElementById("guideConsentCheck");
          renderModalContent(m, Boolean(check && check.checked));
        }
      });
    }
    return modal;
  }

  function openGuide(forceConsent, initialTab) {
    const user = (typeof Auth !== "undefined") ? Auth.getUser() : null;
    const isAdmin = isAdminUser();
    isConsentMode = Boolean(user && !user.termsAccepted && (forceConsent || user.termsAccepted === false));

    if (initialTab && (isAdmin || (initialTab !== "admin" && initialTab !== "admin_rules"))) {
      activeTab = initialTab;
      hasUserSelectedTab = true;
    } else if (isConsentMode) {
      activeTab = "user";
    } else if (!hasUserSelectedTab) {
      activeTab = (isAdmin && isAdminPage()) ? "admin" : "user";
    } else if (!isAdmin && (activeTab === "admin" || activeTab === "admin_rules")) {
      activeTab = "user";
    }

    const modal = ensureModal();
    if (isConsentMode) {
      modal.dataset.locked = "true";
    } else {
      delete modal.dataset.locked;
    }
    renderModalContent(modal, false);
    if (typeof Utils !== "undefined") {
      Utils.openModal(MODAL_ID);
    } else {
      modal.classList.add("show");
    }
  }

  async function checkOnboarding() {
    if (typeof Auth === "undefined" || !Auth.isLoggedIn()) return;
    const user = Auth.getUser();
    if (!user) return;
    if (user.termsAccepted === true) return;

    if (user.termsAccepted === false) {
      openGuide(true);
      return;
    }

    if (typeof API !== "undefined" && API.get) {
      try {
        const res = await API.get("getTermsStatus");
        if (res && res.success) {
          if (res.termsAccepted) {
            Auth.updateSession({ termsAccepted: true, termsAcceptedAt: res.termsAcceptedAt || "" });
          } else {
            Auth.updateSession({ termsAccepted: false });
            openGuide(true);
          }
        }
      } catch (e) {}
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    checkOnboarding();
  });

  return {
    openGuide,
    checkOnboarding
  };
})();

if (typeof window !== "undefined") {
  window.Onboarding = Onboarding;
}
