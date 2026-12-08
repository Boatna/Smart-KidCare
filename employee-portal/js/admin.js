document.addEventListener("DOMContentLoaded", () => {

  if (!Auth.requireAdmin("index.html")) {
    return;
  }

  Utils.setupNavbar();
  Utils.initModals();

  const tr = (k, fb, vars) => (typeof I18n !== "undefined" ? I18n.t(k, vars) : fb);
  const pick = (obj, thKey, myKey) => (typeof I18n !== "undefined" ? I18n.pick(obj, thKey, myKey) : (obj && obj[thKey]) || "");

  const currentAdmin = Auth.getUser();
  const adminId = currentAdmin ? currentAdmin.employeeId : "Admin";

  function toDateInputValue(value) {
    if (value) {
      const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    }
    const now = new Date();
    const y = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    return `${y}-${mm}-${dd}`;
  }

  function setSelectValue(selectId, value, fallbackValue, aliasMap) {
    const el = document.getElementById(selectId);
    if (!el) return;
    let raw = String(value || "").trim();
    if (aliasMap && raw && aliasMap[raw.toLowerCase()]) {
      raw = aliasMap[raw.toLowerCase()];
    }
    const target = raw || String(fallbackValue || "").trim();
    const options = Array.from(el.options);
    const matched = options.find(opt => opt.value.toLowerCase() === target.toLowerCase());
    if (matched) {
      el.value = matched.value;
    } else if (raw) {
      const customOpt = document.createElement("option");
      customOpt.value = raw;
      customOpt.textContent = raw;
      el.appendChild(customOpt);
      el.value = raw;
    } else if (fallbackValue) {
      el.value = fallbackValue;
    }
  }

  const navItems = document.querySelectorAll(".admin-nav-item");
  const tabPanes = document.querySelectorAll(".admin-tab-pane");

  navItems.forEach(item => {
    item.addEventListener("click", () => {
      const targetTab = item.getAttribute("data-tab");
      navItems.forEach(i => i.classList.remove("active"));
      tabPanes.forEach(p => {
        p.classList.remove("active");
        p.classList.remove("animate-fade-in");
      });

      item.classList.add("active");
      const activePane = document.getElementById(targetTab);
      if (activePane) {
        activePane.classList.add("active");
        activePane.classList.add("animate-fade-in");
      }

      handleTabChange(targetTab);
    });
  });

  function handleTabChange(tab) {
    switch (tab) {
      case "tab-dashboard": loadDashboardStats(); break;
      case "tab-news": loadAdminNews(); break;
      case "tab-videos": loadAdminVideos(); break;
      case "tab-apps": loadAdminApps(); break;
      case "tab-users": loadAdminUsers(); break;
      case "tab-contacts": loadAdminContacts(); break;
      case "tab-loginlogs": loadLoginLogs(); break;
      case "tab-adminlogs": loadAdminLogs(); break;
    }
  }

  async function loadDashboardStats() {
    try {
      const res = await API.get("getDashboardStats");

      if (res.success && res.stats) {
        Utils.animateCounter(document.getElementById("statUsers"), res.stats.users || 0, 700);
        Utils.animateCounter(document.getElementById("statNews"), res.stats.news || 0, 700);
        Utils.animateCounter(document.getElementById("statApps"), res.stats.apps || 0, 700);
        Utils.animateCounter(document.getElementById("statContacts"), res.stats.contacts || 0, 700);
      } else {
        ["statUsers", "statNews", "statApps", "statContacts"].forEach(id => {
          const el = document.getElementById(id);
          if (el) el.innerText = "-";
        });
        console.warn("Dashboard stats failed:", res.message);
      }
    } catch (e) {
      console.error("Failed to load dashboard stats", e);
    }
  }

  let adminNewsList = [];
  const newsTableBody = document.getElementById("newsTableBody");
  const searchAdminNews = document.getElementById("searchAdminNews");

  async function loadAdminNews() {
    newsTableBody.innerHTML = Utils.renderTableSkeletons(5, 6);

    try {
      const res = await API.get("getNews", { all: "true" });

      if (res.success && Array.isArray(res.data)) {
        adminNewsList = res.data;
        renderAdminNews();
      } else {
        newsTableBody.innerHTML = `<tr><td colspan="6" class="empty-state animate-fade-in">${Utils.escapeHtml(res.message || "ไม่สามารถโหลดข้อมูลข่าวสารได้")}</td></tr>`;
      }
    } catch (e) {
      newsTableBody.innerHTML = `<tr><td colspan="6" class="empty-state">เกิดข้อผิดพลาดในการโหลดข้อมูล</td></tr>`;
    }
  }

  function renderAdminNews() {
    const q = (searchAdminNews ? searchAdminNews.value : "").toLowerCase().trim();
    const filtered = adminNewsList.filter(n =>
      !q || (n.title && n.title.toLowerCase().includes(q)) ||
      (n.titleMy && n.titleMy.toLowerCase().includes(q)) ||
      (n.category && n.category.toLowerCase().includes(q)) ||
      (n.detail && n.detail.toLowerCase().includes(q)) ||
      (n.detailMy && n.detailMy.toLowerCase().includes(q))
    );

    if (filtered.length === 0) {
      newsTableBody.innerHTML = `<tr><td colspan="6" class="empty-state animate-fade-in">${Utils.escapeHtml(tr("admin_news_empty", "ไม่พบข้อมูลข่าวสาร"))}</td></tr>`;
      return;
    }

    newsTableBody.innerHTML = filtered.map((item, idx) => {
      const isActive = (item.status || "Active").toLowerCase() === "active";
      const statusBadge = isActive ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-danger">Inactive</span>';
      const delay = Math.min(idx * 0.04, 0.3);
      const primaryTitle = pick(item, "title", "titleMy");
      const primaryDetail = pick(item, "detail", "detailMy");
      const currentLang = (typeof I18n !== "undefined") ? I18n.getLang() : "th";
      const altLangTag = currentLang === "my" ? "TH" : "MY";
      const altLangClass = currentLang === "my" ? "lang-tag-th" : "lang-tag-my";
      const altTitle = currentLang === "my" ? (item.title || "") : (item.titleMy || "");
      const altTitleBadge = (altTitle && altTitle !== primaryTitle)
        ? `<div class="bilingual-subline"><span class="lang-tag ${altLangClass}">${altLangTag}</span> ${Utils.escapeHtml(altTitle)}</div>`
        : "";

      return `
        <tr class="animate-fade-in" style="animation-delay: ${delay}s;">
          <td><strong>${Utils.escapeHtml(item.id)}</strong></td>
          <td style="max-width: 280px;">
            <div style="font-weight: 600;">${Utils.escapeHtml(primaryTitle)}</div>
            ${altTitleBadge}
            <small style="color: var(--text-secondary); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; line-clamp: 1; overflow: hidden;">${Utils.escapeHtml(primaryDetail)}</small>
          </td>
          <td><span class="badge badge-primary">${Utils.escapeHtml(item.category || 'General')}</span></td>
          <td>${Utils.escapeHtml(Utils.formatDate(item.publishDate))}</td>
          <td>${statusBadge}</td>
          <td>
            <div class="table-actions">
              <button class="btn btn-secondary btn-sm" data-id="${Utils.escapeHtml(item.id)}" onclick="editNews(this.dataset.id)" title="แก้ไข">
                ${Utils.getIcon('edit')}
              </button>
              <button class="btn btn-${isActive ? 'warning' : 'success'} btn-sm" data-id="${Utils.escapeHtml(item.id)}" data-status="${isActive ? 'Inactive' : 'Active'}" onclick="toggleNewsStatus(this.dataset.id, this.dataset.status)" title="${isActive ? 'ปิดการมองเห็น' : 'เปิดการมองเห็น'}">
                ${Utils.getIcon('power')}
              </button>
              <button class="btn btn-danger btn-sm" data-id="${Utils.escapeHtml(item.id)}" onclick="deleteNews(this.dataset.id)" title="ลบ">
                ${Utils.getIcon('trash')}
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  if (searchAdminNews) {
    let timeout;
    searchAdminNews.addEventListener("input", () => {
      clearTimeout(timeout);
      timeout = setTimeout(renderAdminNews, 150);
    });
  }

  let selectedNewsImageFile = null;
  const newsImageDropzone = document.getElementById("newsImageDropzone");
  const newsImageFileInput = document.getElementById("newsImageFileInput");
  const dropzonePrompt = document.getElementById("dropzonePrompt");
  const dropzonePreview = document.getElementById("dropzonePreview");
  const newsPreviewImg = document.getElementById("newsPreviewImg");
  const previewFileName = document.getElementById("previewFileName");
  const previewFileSize = document.getElementById("previewFileSize");
  const previewUploadStatus = document.getElementById("previewUploadStatus");
  const btnRemoveNewsImage = document.getElementById("btnRemoveNewsImage");
  const toggleImageUrlInput = document.getElementById("toggleImageUrlInput");
  const imageUrlWrapper = document.getElementById("imageUrlWrapper");
  const newsImageUrlInput = document.getElementById("newsImageUrl");

  function resetNewsImageDropzone() {
    selectedNewsImageFile = null;
    if (newsImageFileInput) newsImageFileInput.value = "";
    if (dropzonePrompt) dropzonePrompt.style.display = "flex";
    if (dropzonePreview) dropzonePreview.style.display = "none";
    if (newsPreviewImg) {
      newsPreviewImg.onerror = null;
      newsPreviewImg.src = "";
    }
    if (newsImageDropzone) newsImageDropzone.classList.remove("dragover");
  }

  async function showNewsImagePreview(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      Utils.showToast("กรุณาเลือกไฟล์รูปภาพเท่านั้น (PNG, JPG, JPEG, WEBP)", "warning");
      return;
    }

    try {
      if (dropzonePrompt) dropzonePrompt.style.display = "none";
      if (dropzonePreview) dropzonePreview.style.display = "flex";
      if (previewFileName) previewFileName.innerText = file.name;
      if (previewFileSize) previewFileSize.innerText = tr("admin_news_img_compressing", "กำลังปรับขนาดและบีบอัดรูปภาพ...");

      const compressed = await Utils.compressImage(file, 1400, 0.82);
      selectedNewsImageFile = compressed;

      if (newsPreviewImg) {
        newsPreviewImg.onerror = null;
        newsPreviewImg.src = compressed.dataUrl;
      }
      if (previewFileName) previewFileName.innerText = compressed.fileName;
      if (previewFileSize) {
        const kb = (compressed.size / 1024).toFixed(1);
        const origKb = (file.size / 1024).toFixed(1);
        previewFileSize.innerText = `${kb} KB (ปรับขนาดจาก ${origKb} KB)`;
      }
      if (previewUploadStatus) {
        previewUploadStatus.className = "preview-status badge badge-primary";
        previewUploadStatus.innerText = tr("admin_news_img_ready", "พร้อมบันทึกลง Google Drive");
      }
    } catch (err) {
      Utils.showToast("เกิดข้อผิดพลาดในการประมวลผลรูปภาพ: " + (err.message || err), "danger");
      resetNewsImageDropzone();
    }
  }

  if (newsImageDropzone) {
    newsImageDropzone.addEventListener("click", (e) => {
      if (e.target.closest("#btnRemoveNewsImage")) return;
      if (newsImageFileInput) newsImageFileInput.click();
    });

    newsImageDropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      newsImageDropzone.classList.add("dragover");
    });

    newsImageDropzone.addEventListener("dragleave", () => {
      newsImageDropzone.classList.remove("dragover");
    });

    newsImageDropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      newsImageDropzone.classList.remove("dragover");
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        showNewsImagePreview(e.dataTransfer.files[0]);
      }
    });
  }

  if (newsImageFileInput) {
    newsImageFileInput.addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) {
        showNewsImagePreview(e.target.files[0]);
      }
    });
  }

  if (btnRemoveNewsImage) {
    btnRemoveNewsImage.addEventListener("click", (e) => {
      e.stopPropagation();
      resetNewsImageDropzone();
      if (newsImageUrlInput) newsImageUrlInput.value = "";
    });
  }

  if (toggleImageUrlInput && imageUrlWrapper) {
    toggleImageUrlInput.addEventListener("click", () => {
      const isHidden = imageUrlWrapper.style.display === "none";
      imageUrlWrapper.style.display = isHidden ? "block" : "none";
      toggleImageUrlInput.innerText = isHidden
        ? tr("admin_news_img_url_hide", "▲ ซ่อนการระบุ URL รูปภาพ")
        : tr("admin_news_img_url_show", "🔗 หรือระบุ URL รูปภาพโดยตรง");
    });
  }

  if (newsImageUrlInput) {
    newsImageUrlInput.addEventListener("blur", (e) => {
      const val = e.target.value.trim();
      if (!val) return;
      const normalized = Utils.formatDriveImageUrl(val);
      if (normalized !== val) {
        e.target.value = normalized;
        Utils.showToast("แปลงลิงก์ Google Drive เป็น Direct Web Image เรียบร้อยแล้ว", "info");
      }
    });
  }

  const newsForm = document.getElementById("newsForm");
  window.openCreateNewsModal = function() {
    newsForm.reset();
    resetNewsImageDropzone();
    if (newsImageUrlInput) newsImageUrlInput.value = "";
    if (imageUrlWrapper) imageUrlWrapper.style.display = "none";
    if (toggleImageUrlInput) toggleImageUrlInput.innerText = tr("admin_news_img_url_show", "🔗 หรือระบุ URL รูปภาพโดยตรง");
    document.getElementById("newsModalTitle").innerText = tr("admin_news_modal_add", "เพิ่มข่าวสารองค์กร");
    document.getElementById("newsId").value = "";
    document.getElementById("newsTitleMy").value = "";
    document.getElementById("newsDetailMy").value = "";
    document.getElementById("newsPublishDate").value = toDateInputValue();
    document.getElementById("newsStatus").value = "Active";
    Utils.openModal("newsModal");
  };

  window.editNews = function(id) {
    const item = adminNewsList.find(n => String(n.id) === String(id));
    if (!item) return;

    resetNewsImageDropzone();
    if (imageUrlWrapper) imageUrlWrapper.style.display = "none";
    if (toggleImageUrlInput) toggleImageUrlInput.innerText = tr("admin_news_img_url_show", "🔗 หรือระบุ URL รูปภาพโดยตรง");

    document.getElementById("newsModalTitle").innerText = tr("admin_news_modal_edit", "แก้ไขข่าวสารองค์กร");
    document.getElementById("newsId").value = item.id;
    document.getElementById("newsTitle").value = item.title || "";
    document.getElementById("newsTitleMy").value = item.titleMy || "";
    setSelectValue("newsCategory", item.category, "Announcement");
    document.getElementById("newsImageUrl").value = item.imageUrl || "";
    document.getElementById("newsUrl").value = item.url || "";
    document.getElementById("newsPublishDate").value = toDateInputValue(item.publishDate);
    setSelectValue("newsStatus", item.status, "Active");
    document.getElementById("newsDetail").value = item.detail || "";
    document.getElementById("newsDetailMy").value = item.detailMy || "";

    if (item.imageUrl && item.imageUrl.trim() !== "") {
      const safeImg = Utils.safeUrl(item.imageUrl);
      const cleanImg = (safeImg && safeImg !== "#") ? safeImg : "";
      const displayUrl = Utils.formatDriveImageUrl(cleanImg);
      if (newsPreviewImg && displayUrl) {
        newsPreviewImg.dataset.triedThumbnail = "";
        newsPreviewImg.onerror = () => Utils.handleImageError(newsPreviewImg, cleanImg);
        newsPreviewImg.src = displayUrl;
      }
      if (previewFileName) previewFileName.innerText = tr("admin_news_img_current", "รูปภาพปัจจุบัน");
      if (previewFileSize) previewFileSize.innerText = item.imageUrl.includes("drive.google.com") || item.imageUrl.includes("googleusercontent.com") ? "Google Drive Image" : "Image URL";
      if (previewUploadStatus) {
        previewUploadStatus.className = "preview-status badge badge-success";
        previewUploadStatus.innerText = tr("admin_news_img_in_use", "รูปที่กำลังใช้งาน");
      }
      if (dropzonePrompt) dropzonePrompt.style.display = "none";
      if (dropzonePreview) dropzonePreview.style.display = "flex";
    }

    Utils.openModal("newsModal");
  };

  if (newsForm) {
    newsForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const submitBtn = newsForm.querySelector("button[type='submit']");
      const originalBtnHtml = submitBtn ? submitBtn.innerHTML : "บันทึกข้อมูล";

      const id = document.getElementById("newsId").value;
      let finalImageUrl = (newsImageUrlInput ? newsImageUrlInput.value : "").trim();

      if (selectedNewsImageFile && selectedNewsImageFile.dataUrl) {
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = `<span class="spinner" style="width: 18px; height: 18px; border-width: 2px;"></span> กำลังบันทึกรูปลง Google Drive...`;
        }

        try {
          const uploadRes = await API.post("uploadNewsImage", {
            fileData: selectedNewsImageFile.dataUrl,
            fileName: selectedNewsImageFile.fileName,
            mimeType: selectedNewsImageFile.mimeType,
            adminId: adminId
          });

          if (uploadRes && uploadRes.success && uploadRes.imageUrl) {
            finalImageUrl = uploadRes.imageUrl;
            if (newsImageUrlInput) newsImageUrlInput.value = finalImageUrl;
            selectedNewsImageFile = null;
            if (newsImageFileInput) newsImageFileInput.value = "";
            if (previewUploadStatus) {
              previewUploadStatus.className = "preview-status badge badge-success";
              previewUploadStatus.innerText = tr("admin_news_img_in_use", "รูปที่กำลังใช้งาน");
            }
          } else {
            Utils.showToast(uploadRes ? uploadRes.message : "อัปโหลดรูปลง Google Drive ไม่สำเร็จ", "danger");
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.innerHTML = originalBtnHtml;
            }
            return;
          }
        } catch (uploadErr) {
          Utils.showToast("เกิดข้อผิดพลาดในการเชื่อมต่อเพื่ออัปโหลดรูปภาพ", "danger");
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalBtnHtml;
          }
          return;
        }
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span class="spinner" style="width: 18px; height: 18px; border-width: 2px;"></span> กำลังบันทึกข้อมูล...`;
      }

      const payload = {
        id: id,
        title: document.getElementById("newsTitle").value.trim(),
        titleMy: document.getElementById("newsTitleMy").value.trim(),
        category: document.getElementById("newsCategory").value,
        imageUrl: finalImageUrl,
        url: document.getElementById("newsUrl").value.trim(),
        publishDate: document.getElementById("newsPublishDate").value,
        status: document.getElementById("newsStatus").value,
        detail: document.getElementById("newsDetail").value.trim(),
        detailMy: document.getElementById("newsDetailMy").value.trim(),
        adminId: adminId
      };

      const action = id ? "updateNews" : "addNews";
      try {
        const res = await API.post(action, payload);
        if (res.success) {
          Utils.showToast(res.message || "บันทึกข้อมูลเรียบร้อยแล้ว", "success");
          Utils.closeModal("newsModal");
          resetNewsImageDropzone();
          loadAdminNews();
          loadDashboardStats();
        } else {
          Utils.showToast(res.message || "บันทึกล้มเหลว", "danger");
        }
      } catch (err) {
        Utils.showToast("เกิดข้อผิดพลาดในการเชื่อมต่อ", "danger");
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnHtml;
        }
      }
    });
  }

  window.deleteNews = async function(id) {
    const item = adminNewsList.find(n => String(n.id) === String(id));
    const title = item ? pick(item, "title", "titleMy") : id;
    if (!confirm(tr("admin_confirm_delete_news", `คุณแน่ใจหรือไม่ว่าต้องการลบข่าว "${title}"?`, { name: title }))) return;
    try {
      const res = await API.post("deleteNews", { id, adminId });
      if (res.success) {
        Utils.showToast("ลบข่าวเรียบร้อยแล้ว", "success");
        loadAdminNews();
        loadDashboardStats();
      } else {
        Utils.showToast(res.message || "ลบไม่สำเร็จ", "danger");
      }
    } catch (e) {
      Utils.showToast("เกิดข้อผิดพลาด", "danger");
    }
  };

  window.toggleNewsStatus = async function(id, status) {
    try {
      const res = await API.post("toggleNewsStatus", { id, status, adminId });
      if (res.success) {
        Utils.showToast(res.message, "success");
        loadAdminNews();
        loadDashboardStats();
      } else {
        Utils.showToast(res.message || "เปลี่ยนสถานะไม่สำเร็จ", "danger");
      }
    } catch (e) {
      Utils.showToast("เกิดข้อผิดพลาด", "danger");
    }
  };

  let adminAppsList = [];
  const DEFAULT_DEPARTMENTS = [
    "งานไอที",
    "แผนกประกอบแอร์",
    "แผนกเชื่อม",
    "แผนกคอยล์",
    "แผนกไฟฟ้า",
    "แผนกตรวจสอบคุณภาพ",
    "Human Resources",
    "Management",
    "General"
  ];
  let knownDepartments = [...DEFAULT_DEPARTMENTS];
  const appsTableBody = document.getElementById("appsTableBody");
  const searchAdminApps = document.getElementById("searchAdminApps");

  function syncDepartmentDatalist() {
    const dl = document.getElementById("departmentList");
    if (!dl) return;
    dl.innerHTML = knownDepartments.map(d => `<option value="${Utils.escapeHtml(d)}">`).join("");
  }

  function mergeDepartments(depts) {
    if (!Array.isArray(depts)) return;
    const seen = new Set(knownDepartments.map(d => d.trim().toLowerCase()));
    let changed = false;
    depts.forEach(d => {
      const s = String(d || "").trim();
      if (!s) return;
      const low = s.toLowerCase();
      if (low === "all" || low === "*" || s === "ทั้งหมด" || s === "ทุกแผนก") return;
      if (!seen.has(low)) {
        seen.add(low);
        knownDepartments.push(s);
        changed = true;
      }
    });
    if (changed) syncDepartmentDatalist();
  }

  async function loadDepartments() {
    try {
      const res = await API.get("getDepartments");
      if (res && res.success && Array.isArray(res.data)) {
        mergeDepartments(res.data);
      }
    } catch (e) {}
  }

  async function loadAdminApps() {
    appsTableBody.innerHTML = Utils.renderTableSkeletons(5, 8);
    try {
      const [res] = await Promise.all([
        API.get("getApps", { all: "true" }),
        loadDepartments()
      ]);

      if (res.success && Array.isArray(res.data)) {
        adminAppsList = res.data;
        adminAppsList.forEach(a => mergeDepartments(a.allowedDepartments));
        renderAdminApps();
      } else {
        appsTableBody.innerHTML = `<tr><td colspan="8" class="empty-state animate-fade-in">${Utils.escapeHtml(res.message || "ไม่สามารถโหลดข้อมูลแอปพลิเคชันได้")}</td></tr>`;
      }
    } catch (e) {
      appsTableBody.innerHTML = `<tr><td colspan="8" class="empty-state">เกิดข้อผิดพลาดในการโหลดข้อมูล</td></tr>`;
    }
  }

  function renderDeptBadges(allowedDepts) {
    if (!Array.isArray(allowedDepts) || allowedDepts.length === 0) {
      return `<span class="badge badge-success">${Utils.escapeHtml(tr("admin_dept_badge_all", "ทุกแผนก"))}</span>`;
    }
    const maxShow = 2;
    const shown = allowedDepts.slice(0, maxShow).map(d =>
      `<span class="badge badge-secondary" style="font-size: 0.72rem;">${Utils.escapeHtml(d)}</span>`
    ).join(" ");
    const rest = allowedDepts.length - maxShow;
    const more = rest > 0
      ? ` <span class="badge badge-primary" style="font-size: 0.72rem;" title="${Utils.escapeHtml(allowedDepts.join(", "))}">+${rest}</span>`
      : "";
    return `<div style="display: flex; flex-wrap: wrap; gap: 0.25rem;" title="${Utils.escapeHtml(allowedDepts.join(", "))}">${shown}${more}</div>`;
  }

  function renderAdminApps() {
    const q = (searchAdminApps ? searchAdminApps.value : "").toLowerCase().trim();
    const filtered = adminAppsList.filter(a =>
      !q ||
      (a.appName && a.appName.toLowerCase().includes(q)) ||
      (a.appNameMy && a.appNameMy.toLowerCase().includes(q)) ||
      (a.category && a.category.toLowerCase().includes(q)) ||
      (Array.isArray(a.allowedDepartments) && a.allowedDepartments.some(d => d.toLowerCase().includes(q)))
    );

    if (filtered.length === 0) {
      appsTableBody.innerHTML = `<tr><td colspan="8" class="empty-state animate-fade-in">${Utils.escapeHtml(tr("admin_apps_empty", "ไม่พบรายการแอปพลิเคชัน"))}</td></tr>`;
      return;
    }

    appsTableBody.innerHTML = filtered.map((app, idx) => {
      const isActive = (app.status || "Active").toLowerCase() === "active";
      const statusBadge = isActive ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-danger">Inactive</span>';
      const delay = Math.min(idx * 0.04, 0.3);
      const primaryName = pick(app, "appName", "appNameMy");
      const primaryDesc = pick(app, "description", "descriptionMy");
      const currentLang = (typeof I18n !== "undefined") ? I18n.getLang() : "th";
      const altLangTag = currentLang === "my" ? "TH" : "MY";
      const altLangClass = currentLang === "my" ? "lang-tag-th" : "lang-tag-my";
      const altName = currentLang === "my" ? (app.appName || "") : (app.appNameMy || "");
      const altNameLine = (altName && altName !== primaryName)
        ? `<div class="bilingual-subline"><span class="lang-tag ${altLangClass}">${altLangTag}</span> ${Utils.escapeHtml(altName)}</div>`
        : "";

      return `
        <tr class="animate-fade-in" style="animation-delay: ${delay}s;">
          <td><strong>${Utils.escapeHtml(app.id)}</strong></td>
          <td>
            <div style="font-weight: 600;">${Utils.escapeHtml(primaryName)}</div>
            ${altNameLine}
            <small style="color: var(--text-secondary);">${Utils.escapeHtml(primaryDesc || '')}</small>
          </td>
          <td><span class="badge badge-primary">${Utils.escapeHtml(app.category)}</span></td>
          <td><span class="badge badge-secondary">${Utils.escapeHtml(app.type)}</span></td>
          <td>${renderDeptBadges(app.allowedDepartments)}</td>
          <td style="max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;"><a href="${Utils.escapeHtml(Utils.safeUrl(app.url))}" target="_blank" rel="noopener noreferrer">${Utils.escapeHtml(app.url)}</a></td>
          <td>${statusBadge}</td>
          <td>
            <div class="table-actions">
              <button class="btn btn-secondary btn-sm" data-id="${Utils.escapeHtml(app.id)}" onclick="editApp(this.dataset.id)" title="แก้ไข">
                ${Utils.getIcon('edit')}
              </button>
              <button class="btn btn-${isActive ? 'warning' : 'success'} btn-sm" data-id="${Utils.escapeHtml(app.id)}" data-status="${isActive ? 'Inactive' : 'Active'}" onclick="toggleAppStatus(this.dataset.id, this.dataset.status)" title="${isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}">
                ${Utils.getIcon('power')}
              </button>
              <button class="btn btn-danger btn-sm" data-id="${Utils.escapeHtml(app.id)}" onclick="deleteApp(this.dataset.id)" title="ลบ">
                ${Utils.getIcon('trash')}
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  if (searchAdminApps) {
    let timeout;
    searchAdminApps.addEventListener("input", () => {
      clearTimeout(timeout);
      timeout = setTimeout(renderAdminApps, 150);
    });
  }

  const appDeptPickerContainer = document.getElementById("appDeptPickerContainer");
  const appDepartmentsGrid = document.getElementById("appDepartmentsGrid");
  const newCustomDeptInput = document.getElementById("newCustomDeptInput");
  const btnAddCustomDept = document.getElementById("btnAddCustomDept");
  let appDeptDirty = false;
  let appModalSeq = 0;

  function getAppDeptMode() {
    const checked = document.querySelector('input[name="appDeptMode"]:checked');
    return checked ? checked.value : "ALL";
  }

  function setAppDeptMode(mode) {
    document.querySelectorAll('input[name="appDeptMode"]').forEach(r => {
      r.checked = (r.value === mode);
    });
    if (appDeptPickerContainer) {
      appDeptPickerContainer.style.display = mode === "SPECIFIC" ? "block" : "none";
    }
  }

  function renderAppDeptCheckboxes(selectedList) {
    if (!appDepartmentsGrid) return;
    const selectedSet = new Set((selectedList || []).map(d => String(d).trim().toLowerCase()));
    appDepartmentsGrid.innerHTML = knownDepartments.map(dept => {
      const checked = selectedSet.has(dept.trim().toLowerCase()) ? "checked" : "";
      return `
        <label class="dept-chip-check">
          <input type="checkbox" name="appAllowedDept" value="${Utils.escapeHtml(dept)}" ${checked}>
          <span>${Utils.escapeHtml(dept)}</span>
        </label>
      `;
    }).join("");
  }

  function getSelectedAppDepartments() {
    return Array.from(document.querySelectorAll('input[name="appAllowedDept"]:checked')).map(cb => cb.value);
  }

  if (appDepartmentsGrid) {
    appDepartmentsGrid.addEventListener("change", () => {
      appDeptDirty = true;
    });
  }

  document.querySelectorAll('input[name="appDeptMode"]').forEach(radio => {
    radio.addEventListener("change", () => {
      appDeptDirty = true;
      setAppDeptMode(radio.value);
    });
  });

  if (btnAddCustomDept && newCustomDeptInput) {
    btnAddCustomDept.addEventListener("click", () => {
      const val = newCustomDeptInput.value.trim();
      if (!val) return;
      appDeptDirty = true;
      const already = knownDepartments.some(d => d.trim().toLowerCase() === val.toLowerCase());
      const currentSelected = getSelectedAppDepartments();
      mergeDepartments([val]);
      if (!currentSelected.some(d => d.trim().toLowerCase() === val.toLowerCase())) {
        currentSelected.push(val);
      }
      renderAppDeptCheckboxes(currentSelected);
      newCustomDeptInput.value = "";
      if (already) {
        Utils.showToast(tr("admin_dept_duplicate", "แผนกนี้มีอยู่ในรายการแล้ว"), "info");
      }
    });
    newCustomDeptInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        btnAddCustomDept.click();
      }
    });
  }

  const appForm = document.getElementById("appForm");
  window.openCreateAppModal = async function() {
    const seq = ++appModalSeq;
    appDeptDirty = false;
    appForm.reset();
    document.getElementById("appModalTitle").innerText = tr("admin_apps_modal_add", "เพิ่มแอปพลิเคชันใหม่");
    document.getElementById("appId").value = "";
    document.getElementById("appNameMy").value = "";
    document.getElementById("appDescriptionMy").value = "";
    document.getElementById("appCategory").value = "HR";
    document.getElementById("appType").value = "Internal";
    document.getElementById("appStatus").value = "Active";
    setAppDeptMode("ALL");
    renderAppDeptCheckboxes([]);
    Utils.openModal("appModal");
    await loadDepartments();
    if (seq !== appModalSeq) return;
    renderAppDeptCheckboxes(appDeptDirty ? getSelectedAppDepartments() : []);
  };

  window.editApp = async function(id) {
    const item = adminAppsList.find(a => String(a.id) === String(id));
    if (!item) return;

    const seq = ++appModalSeq;
    appDeptDirty = false;
    if (newCustomDeptInput) newCustomDeptInput.value = "";
    document.getElementById("appModalTitle").innerText = tr("admin_apps_modal_edit", "แก้ไขข้อมูลแอปพลิเคชัน");
    document.getElementById("appId").value = item.id;
    document.getElementById("appName").value = item.appName || "";
    document.getElementById("appNameMy").value = item.appNameMy || "";
    document.getElementById("appDescription").value = item.description || "";
    document.getElementById("appDescriptionMy").value = item.descriptionMy || "";
    document.getElementById("appUrl").value = item.url || "";
    setSelectValue("appIcon", item.icon, "layout-grid", { "grid": "layout-grid" });
    setSelectValue("appCategory", item.category, "HR");
    setSelectValue("appType", item.type, "Internal");
    setSelectValue("appStatus", item.status, "Active");

    const allowed = Array.isArray(item.allowedDepartments) ? item.allowedDepartments : [];
    mergeDepartments(allowed);
    setAppDeptMode(allowed.length > 0 ? "SPECIFIC" : "ALL");
    renderAppDeptCheckboxes(allowed);
    Utils.openModal("appModal");
    await loadDepartments();
    if (seq !== appModalSeq) return;
    renderAppDeptCheckboxes(appDeptDirty ? getSelectedAppDepartments() : allowed);
  };

  if (appForm) {
    appForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = document.getElementById("appId").value;
      const mode = getAppDeptMode();
      const selectedDepts = mode === "SPECIFIC" ? getSelectedAppDepartments() : [];

      if (mode === "SPECIFIC" && selectedDepts.length === 0) {
        Utils.showToast(tr("admin_dept_select_warn", "กรุณาเลือกอย่างน้อย 1 แผนก หรือเปลี่ยนเป็น \"ทุกแผนก\""), "warning");
        return;
      }

      const payload = {
        id: id,
        appName: document.getElementById("appName").value.trim(),
        appNameMy: document.getElementById("appNameMy").value.trim(),
        description: document.getElementById("appDescription").value.trim(),
        descriptionMy: document.getElementById("appDescriptionMy").value.trim(),
        url: document.getElementById("appUrl").value.trim(),
        icon: document.getElementById("appIcon").value.trim(),
        category: document.getElementById("appCategory").value,
        type: document.getElementById("appType").value,
        status: document.getElementById("appStatus").value,
        allowedDepartments: selectedDepts,
        adminId: adminId
      };

      const action = id ? "updateApp" : "addApp";
      const submitBtn = appForm.querySelector("button[type='submit']");
      const originalBtnHtml = submitBtn ? submitBtn.innerHTML : "";
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span class="spinner" style="width: 18px; height: 18px; border-width: 2px;"></span> ${Utils.escapeHtml(tr("admin_saving", "กำลังบันทึกข้อมูล..."))}`;
      }
      try {
        const res = await API.post(action, payload);
        if (res.success) {
          Utils.showToast(res.message || "บันทึกเรียบร้อยแล้ว", "success");
          Utils.closeModal("appModal");
          loadAdminApps();
          loadDashboardStats();
        } else {
          Utils.showToast(res.message || "บันทึกล้มเหลว", "danger");
        }
      } catch (err) {
        Utils.showToast(tr("error_connect", "เกิดข้อผิดพลาดในการเชื่อมต่อ"), "danger");
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnHtml;
        }
      }
    });
  }
  
  let matrixDraft = {};
  const searchMatrixApps = document.getElementById("searchMatrixApps");
  const matrixNewDeptInput = document.getElementById("matrixNewDeptInput");
  const btnMatrixAddDept = document.getElementById("btnMatrixAddDept");

  function renderAppDeptMatrix() {
    const head = document.getElementById("appDeptMatrixHead");
    const body = document.getElementById("appDeptMatrixBody");
    if (!head || !body) return;

    head.innerHTML = `
      <tr>
        <th class="matrix-col-app">${Utils.escapeHtml(tr("admin_matrix_app_col", "แอปพลิเคชัน"))}</th>
        <th class="matrix-col-all">${Utils.escapeHtml(tr("admin_matrix_all_col", "ทุกแผนก"))}</th>
        ${knownDepartments.map(d => `<th class="matrix-col-dept">${Utils.escapeHtml(d)}</th>`).join("")}
      </tr>
    `;

    const q = (searchMatrixApps ? searchMatrixApps.value : "").toLowerCase().trim();
    const filteredApps = adminAppsList.filter(a =>
      !q ||
      (a.appName && a.appName.toLowerCase().includes(q)) ||
      (a.appNameMy && a.appNameMy.toLowerCase().includes(q)) ||
      (a.category && a.category.toLowerCase().includes(q))
    );

    if (filteredApps.length === 0) {
      body.innerHTML = `<tr><td colspan="${2 + knownDepartments.length}" class="empty-state">ไม่พบแอปพลิเคชัน</td></tr>`;
      return;
    }

    body.innerHTML = filteredApps.map(app => {
      const state = matrixDraft[app.id] || { all: true, depts: new Set() };
      const title = pick(app, "appName", "appNameMy");
      return `
        <tr data-matrix-row="${Utils.escapeHtml(app.id)}">
          <td>
            <div style="font-weight: 600; font-size: 0.88rem;">${Utils.escapeHtml(title)}</div>
            <small style="color: var(--text-muted);">${Utils.escapeHtml(app.id)} · ${Utils.escapeHtml(app.category)}</small>
          </td>
          <td style="text-align: center;">
            <input type="checkbox" class="matrix-cb" data-matrix-all="${Utils.escapeHtml(app.id)}" ${state.all ? "checked" : ""}>
          </td>
          ${knownDepartments.map(dept => {
            const key = dept.trim().toLowerCase();
            const isChecked = !state.all && state.depts.has(key);
            return `
              <td style="text-align: center;">
                <input type="checkbox" class="matrix-cb" data-matrix-dept="${Utils.escapeHtml(app.id)}" value="${Utils.escapeHtml(dept)}" ${isChecked ? "checked" : ""}>
              </td>
            `;
          }).join("")}
        </tr>
      `;
    }).join("");
  }

  const matrixTable = document.getElementById("appDeptMatrixTable");
  if (matrixTable) {
    matrixTable.addEventListener("change", (e) => {
      const allCb = e.target.closest("input[data-matrix-all]");
      if (allCb) {
        const appId = allCb.getAttribute("data-matrix-all");
        const state = matrixDraft[appId] || { all: true, depts: new Set() };
        state.all = allCb.checked;
        if (state.all) state.depts.clear();
        matrixDraft[appId] = state;
        renderAppDeptMatrix();
        return;
      }

      const deptCb = e.target.closest("input[data-matrix-dept]");
      if (deptCb) {
        const appId = deptCb.getAttribute("data-matrix-dept");
        const deptLow = deptCb.value.trim().toLowerCase();
        const state = matrixDraft[appId] || { all: true, depts: new Set() };
        if (deptCb.checked) {
          state.all = false;
          state.depts.add(deptLow);
        } else {
          state.depts.delete(deptLow);
          if (state.depts.size === 0) state.all = true;
        }
        matrixDraft[appId] = state;
        renderAppDeptMatrix();
      }
    });
  }

  if (searchMatrixApps) {
    searchMatrixApps.addEventListener("input", renderAppDeptMatrix);
  }

  if (btnMatrixAddDept && matrixNewDeptInput) {
    btnMatrixAddDept.addEventListener("click", () => {
      const val = matrixNewDeptInput.value.trim();
      if (!val) return;
      const already = knownDepartments.some(d => d.trim().toLowerCase() === val.toLowerCase());
      mergeDepartments([val]);
      matrixNewDeptInput.value = "";
      renderAppDeptMatrix();
      if (already) {
        Utils.showToast(tr("admin_dept_duplicate", "แผนกนี้มีอยู่ในรายการแล้ว"), "info");
      }
    });
    matrixNewDeptInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        btnMatrixAddDept.click();
      }
    });
  }

  window.openAppDeptMatrixModal = async function() {
    if (adminAppsList.length === 0) {
      await loadAdminApps();
    } else {
      await loadDepartments();
    }
    matrixDraft = {};
    adminAppsList.forEach(app => {
      const allowed = Array.isArray(app.allowedDepartments) ? app.allowedDepartments : [];
      mergeDepartments(allowed);
      matrixDraft[app.id] = {
        all: allowed.length === 0,
        depts: new Set(allowed.map(d => String(d).trim().toLowerCase()))
      };
    });
    if (searchMatrixApps) searchMatrixApps.value = "";
    renderAppDeptMatrix();
    Utils.openModal("appDeptMatrixModal");
  };

  window.saveAppDeptMatrix = async function() {
    if (adminAppsList.length === 0) {
      Utils.showToast(tr("admin_apps_empty", "ไม่พบรายการแอปพลิเคชัน"), "warning");
      return;
    }
    const btn = document.getElementById("btnSaveAppMatrix");
    const originalHtml = btn ? btn.innerHTML : "";
    if (btn) {
      btn.disabled = true;
      btn.innerText = tr("admin_matrix_saving", "กำลังบันทึกสิทธิ์...");
    }

    const deptCanonical = {};
    knownDepartments.forEach(d => { deptCanonical[d.trim().toLowerCase()] = d; });

    const permissions = adminAppsList.map(app => {
      const state = matrixDraft[app.id] || { all: true, depts: new Set() };
      const allowedList = state.all
        ? []
        : Array.from(state.depts).map(low => deptCanonical[low] || low);
      return { id: app.id, allowedDepartments: allowedList };
    });

    try {
      const res = await API.post("saveAppPermissions", { permissions, adminId });
      if (res && res.success) {
        Utils.showToast(res.message || "บันทึกสิทธิ์แผนกเรียบร้อยแล้ว", "success");
        Utils.closeModal("appDeptMatrixModal");
        loadAdminApps();
      } else {
        Utils.showToast((res && res.message) || "บันทึกสิทธิ์ไม่สำเร็จ", "danger");
      }
    } catch (e) {
      Utils.showToast(tr("error_connect", "เกิดข้อผิดพลาดในการเชื่อมต่อ"), "danger");
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = originalHtml;
      }
    }
  };

  window.deleteApp = async function(id) {
    const item = adminAppsList.find(a => String(a.id) === String(id));
    const name = item ? pick(item, "appName", "appNameMy") : id;
    if (!confirm(tr("admin_confirm_delete_app", `คุณแน่ใจหรือไม่ว่าต้องการลบแอป "${name}"?`, { name }))) return;
    try {
      const res = await API.post("deleteApp", { id, adminId });
      if (res.success) {
        Utils.showToast("ลบแอปเรียบร้อยแล้ว", "success");
        loadAdminApps();
        loadDashboardStats();
      } else {
        Utils.showToast((res && res.message) || "ลบไม่สำเร็จ", "danger");
      }
    } catch (e) {
      Utils.showToast("เกิดข้อผิดพลาด", "danger");
    }
  };

  window.toggleAppStatus = async function(id, status) {
    try {
      const res = await API.post("toggleAppStatus", { id, status, adminId });
      if (res.success) {
        Utils.showToast(res.message, "success");
        loadAdminApps();
        loadDashboardStats();
      } else {
        Utils.showToast(res.message || "เปลี่ยนสถานะไม่สำเร็จ", "danger");
      }
    } catch (e) {
      Utils.showToast("เกิดข้อผิดพลาด", "danger");
    }
  };

  let adminUsersList = [];
  const usersTableBody = document.getElementById("usersTableBody");
  const searchAdminUsers = document.getElementById("searchAdminUsers");

  async function loadAdminUsers() {
    usersTableBody.innerHTML = Utils.renderTableSkeletons(5, 8);
    try {
      const res = await API.get("getUsers");

      if (res.success && Array.isArray(res.data)) {
        adminUsersList = res.data;
        mergeDepartments(adminUsersList.map(u => u.department));
        renderAdminUsers();
      } else {
        usersTableBody.innerHTML = `<tr><td colspan="8" class="empty-state animate-fade-in">${Utils.escapeHtml(res.message || "ไม่สามารถโหลดข้อมูลผู้ใช้ได้")}</td></tr>`;
      }
    } catch (e) {
      usersTableBody.innerHTML = `<tr><td colspan="8" class="empty-state">${Utils.escapeHtml(tr("error_load", "เกิดข้อผิดพลาดในการโหลดข้อมูล"))}</td></tr>`;
    }
  }

  function renderAdminUsers() {
    const q = (searchAdminUsers ? searchAdminUsers.value : "").toLowerCase().trim();
    const filtered = adminUsersList.filter(u =>
      !q || (u.employeeId && u.employeeId.toLowerCase().includes(q)) ||
      (u.name && u.name.toLowerCase().includes(q)) ||
      (u.department && u.department.toLowerCase().includes(q)) ||
      (u.position && u.position.toLowerCase().includes(q)) ||
      (u.plant && u.plant.toLowerCase().includes(q))
    );

    if (filtered.length === 0) {
      usersTableBody.innerHTML = `<tr><td colspan="8" class="empty-state animate-fade-in">${Utils.escapeHtml(tr("admin_users_empty", "ไม่พบข้อมูลพนักงาน"))}</td></tr>`;
      return;
    }

    usersTableBody.innerHTML = filtered.map((user, idx) => {
      const isActive = (user.status || "Active").toLowerCase() === "active";
      const statusBadge = isActive ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-danger">Inactive</span>';
      const isAdminBadge = user.isAdmin ? ' <span class="badge badge-warning" style="font-size: 0.72rem; vertical-align: middle;">👑 Admin</span>' : '';
      const delay = Math.min(idx * 0.04, 0.3);

      return `
        <tr class="animate-fade-in" style="animation-delay: ${delay}s;">
          <td><strong>${Utils.escapeHtml(user.employeeId)}</strong></td>
          <td><div><span>${Utils.escapeHtml(user.name)}</span>${isAdminBadge}</div></td>
          <td><span class="badge badge-secondary">${Utils.escapeHtml(user.department || '-')}</span></td>
          <td>${Utils.escapeHtml(user.position || '-')}</td>
          <td><span class="badge badge-info" style="font-size: 0.8rem;">${Utils.escapeHtml(user.plant || '-')}</span></td>
          <td><code>••••</code></td>
          <td>${statusBadge}</td>
          <td>
            <div class="table-actions">
              <button class="btn btn-secondary btn-sm" data-empid="${Utils.escapeHtml(user.employeeId)}" onclick="editUser(this.dataset.empid)" title="แก้ไข">
                ${Utils.getIcon('edit')}
              </button>
              <button class="btn btn-secondary btn-sm" data-empid="${Utils.escapeHtml(user.employeeId)}" onclick="openChangePinModal(this.dataset.empid)" title="เปลี่ยน PIN">
                ${Utils.getIcon('key')}
              </button>
              <button class="btn btn-secondary btn-sm" data-empid="${Utils.escapeHtml(user.employeeId)}" onclick="unlockUser(this.dataset.empid)" title="ปลดล็อกการ Login (กรณีใส่ PIN ผิดเกินกำหนด)">
                🔓
              </button>
              <button class="btn btn-${isActive ? 'warning' : 'success'} btn-sm" data-empid="${Utils.escapeHtml(user.employeeId)}" data-status="${isActive ? 'Inactive' : 'Active'}" onclick="toggleUserStatus(this.dataset.empid, this.dataset.status)" title="${isActive ? 'ปิดการใช้งาน' : 'เปิดการใช้งาน'}">
                ${Utils.getIcon('power')}
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  if (searchAdminUsers) {
    let timeout;
    searchAdminUsers.addEventListener("input", () => {
      clearTimeout(timeout);
      timeout = setTimeout(renderAdminUsers, 150);
    });
  }

  const userForm = document.getElementById("userForm");
  window.openCreateUserModal = function() {
    userForm.reset();
    document.getElementById("userModalTitle").innerText = tr("admin_user_modal_add", "เพิ่มพนักงานใหม่");
    document.getElementById("userEmpId").readOnly = false;
    document.getElementById("userPosition").value = "";
    document.getElementById("userPlant").value = "Tasaki";
    document.getElementById("userPin").required = true;
    document.getElementById("pinFieldGroup").style.display = "block";
    document.getElementById("userStatus").value = "Active";
    const adminCheck = document.getElementById("userIsAdmin");
    if (adminCheck) adminCheck.checked = false;
    Utils.openModal("userModal");
  };

  window.editUser = function(empId) {
    const user = adminUsersList.find(u => String(u.employeeId) === String(empId));
    if (!user) return;

    document.getElementById("userModalTitle").innerText = tr("admin_user_modal_edit", "แก้ไขข้อมูลพนักงาน");
    document.getElementById("userEmpId").value = user.employeeId;
    document.getElementById("userEmpId").readOnly = true;
    document.getElementById("userName").value = user.name;
    document.getElementById("userDepartment").value = user.department || "";
    document.getElementById("userPosition").value = user.position || "";
    document.getElementById("userPlant").value = user.plant || "";
    setSelectValue("userStatus", user.status, "Active");
    document.getElementById("pinFieldGroup").style.display = "none";
    document.getElementById("userPin").required = false;
    const adminCheck = document.getElementById("userIsAdmin");
    if (adminCheck) adminCheck.checked = Boolean(user.isAdmin);

    Utils.openModal("userModal");
  };

  if (userForm) {
    userForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const empId = document.getElementById("userEmpId").value.trim();
      const isCreate = !document.getElementById("userEmpId").readOnly;
      const isAdminRole = document.getElementById("userIsAdmin") ? document.getElementById("userIsAdmin").checked : false;

      const payload = {
        employeeId: empId,
        name: document.getElementById("userName").value.trim(),
        department: document.getElementById("userDepartment").value.trim(),
        position: document.getElementById("userPosition").value.trim(),
        plant: document.getElementById("userPlant").value.trim(),
        status: document.getElementById("userStatus").value,
        isAdmin: isAdminRole,
        adminId: adminId
      };

      if (isCreate) {
        payload.pin = document.getElementById("userPin").value.trim();
        if (!/^\d{4}$/.test(payload.pin)) {
          Utils.showToast("PIN ต้องเป็นตัวเลข 4 หลักเท่านั้น", "warning");
          return;
        }
      }

      const action = isCreate ? "addUser" : "updateUser";
      const submitBtn = userForm.querySelector("button[type='submit']");
      const originalBtnHtml = submitBtn ? submitBtn.innerHTML : "";
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span class="spinner" style="width: 18px; height: 18px; border-width: 2px;"></span> ${Utils.escapeHtml(tr("admin_saving", "กำลังบันทึกข้อมูล..."))}`;
      }
      try {
        const res = await API.post(action, payload);
        if (res.success) {
          Utils.showToast(res.message, "success");
          Utils.closeModal("userModal");
          loadAdminUsers();
          loadDashboardStats();
        } else {
          Utils.showToast((res && res.message) || "บันทึกข้อมูลผู้ใช้งานไม่สำเร็จ", "danger");
        }
      } catch (err) {
        Utils.showToast(tr("error_connect", "เกิดข้อผิดพลาดในการเชื่อมต่อ"), "danger");
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnHtml;
        }
      }
    });
  }

  window.openChangePinModal = function(empId, name) {
    const user = adminUsersList.find(u => String(u.employeeId) === String(empId));
    const displayName = user ? user.name : (name || empId);
    document.getElementById("pinTargetEmpId").value = empId;
    document.getElementById("pinTargetName").innerText = `${empId} - ${displayName}`;
    document.getElementById("newPinInput").value = "";
    Utils.openModal("changePinModal");
  };

  const changePinForm = document.getElementById("changePinForm");
  if (changePinForm) {
    changePinForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const empId = document.getElementById("pinTargetEmpId").value;
      const newPin = document.getElementById("newPinInput").value.trim();

      if (!/^\d{4}$/.test(newPin)) {
        Utils.showToast("PIN ต้องเป็นตัวเลข 4 หลักเท่านั้น", "warning");
        return;
      }

      const submitBtn = changePinForm.querySelector("button[type='submit']");
      const originalBtnHtml = submitBtn ? submitBtn.innerHTML : "";
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span class="spinner" style="width: 18px; height: 18px; border-width: 2px;"></span> ${Utils.escapeHtml(tr("admin_saving", "กำลังบันทึกข้อมูล..."))}`;
      }
      try {
        const res = await API.post("changePin", { employeeId: empId, newPin, adminId });
        if (res.success) {
          Utils.showToast(res.message, "success");
          Utils.closeModal("changePinModal");
          loadAdminUsers();
        } else {
          Utils.showToast((res && res.message) || "เปลี่ยน PIN ไม่สำเร็จ", "danger");
        }
      } catch (err) {
        Utils.showToast(tr("error_title", "เกิดข้อผิดพลาด"), "danger");
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnHtml;
        }
      }
    });
  }

  window.toggleUserStatus = async function(empId, status) {
    try {
      const res = await API.post("toggleUserStatus", { employeeId: empId, status, adminId });
      if (res.success) {
        Utils.showToast(res.message, "success");
        loadAdminUsers();
      } else {
        Utils.showToast(res.message || "เปลี่ยนสถานะไม่สำเร็จ", "danger");
        loadAdminUsers();
      }
    } catch (e) {
      Utils.showToast("เกิดข้อผิดพลาด", "danger");
    }
  };

  window.unlockUser = async function(empId) {
    if (!confirm(tr("admin_confirm_unlock_user", `ปลดล็อกการเข้าสู่ระบบของรหัสพนักงาน ${empId} ใช่หรือไม่?`, { id: empId }))) return;
    try {
      const res = await API.post("unlockUser", { employeeId: empId, adminId });
      if (res.success) {
        Utils.showToast(res.message || "ปลดล็อกสำเร็จ", "success");
      } else {
        Utils.showToast(res.message || "ปลดล็อกไม่สำเร็จ", "danger");
      }
    } catch (e) {
      Utils.showToast("เกิดข้อผิดพลาด", "danger");
    }
  };

  let adminContactsList = [];
  const contactsTableBody = document.getElementById("contactsTableBody");

  async function loadAdminContacts() {
    contactsTableBody.innerHTML = Utils.renderTableSkeletons(5, 7);
    try {
      const res = await API.get("getContactRequests");

      if (res.success && Array.isArray(res.data)) {
        adminContactsList = res.data;
        renderAdminContacts();
      } else {
        contactsTableBody.innerHTML = `<tr><td colspan="7" class="empty-state animate-fade-in">${Utils.escapeHtml(res.message || "ไม่สามารถโหลดรายการแจ้งปัญหาได้")}</td></tr>`;
      }
    } catch (e) {
      contactsTableBody.innerHTML = `<tr><td colspan="7" class="empty-state">เกิดข้อผิดพลาดในการโหลดข้อมูล</td></tr>`;
    }
  }

  window.loadAdminContacts = loadAdminContacts;

  function renderAdminContacts() {
    if (adminContactsList.length === 0) {
      contactsTableBody.innerHTML = `<tr><td colspan="7" class="empty-state animate-fade-in">${Utils.escapeHtml(tr("admin_contacts_empty", "ไม่มีรายการแจ้งปัญหา"))}</td></tr>`;
      return;
    }

    contactsTableBody.innerHTML = adminContactsList.map((req, idx) => {
      let statusBadge = '<span class="badge badge-warning">Open</span>';
      if (req.status === "In Progress") statusBadge = '<span class="badge badge-primary">In Progress</span>';
      if (req.status === "Closed") statusBadge = '<span class="badge badge-success">Closed</span>';
      const delay = Math.min(idx * 0.04, 0.3);

      return `
        <tr class="animate-fade-in" style="animation-delay: ${delay}s;">
          <td><strong>${Utils.escapeHtml(req.id)}</strong></td>
          <td><div><strong>${Utils.escapeHtml(req.employeeId)}</strong><br><small>${Utils.escapeHtml(req.name)}</small></div></td>
          <td><strong>${Utils.escapeHtml(req.topic)}</strong></td>
          <td style="max-width: 250px;"><small>${Utils.escapeHtml(req.detail)}</small></td>
          <td>${Utils.escapeHtml(Utils.formatDateTime(req.createdDate))}</td>
          <td>${statusBadge}</td>
          <td>
            <select class="form-control" style="padding: 0.3rem 0.5rem; font-size: 0.8rem;" data-id="${Utils.escapeHtml(req.id)}" onchange="updateContactStatus(this.dataset.id, this.value)">
              <option value="Open" ${req.status === 'Open' ? 'selected' : ''}>Open</option>
              <option value="In Progress" ${req.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
              <option value="Closed" ${req.status === 'Closed' ? 'selected' : ''}>Closed</option>
            </select>
          </td>
        </tr>
      `;
    }).join("");
  }

  window.updateContactStatus = async function(id, status) {
    try {
      const res = await API.post("updateContactStatus", { id, status, adminId });
      if (res.success) {
        Utils.showToast(res.message, "success");
      } else {
        Utils.showToast(res.message || "อัปเดตสถานะไม่สำเร็จ", "danger");
      }
      loadAdminContacts();
    } catch (e) {
      Utils.showToast("เกิดข้อผิดพลาด", "danger");
    }
  };

  let loginLogsRaw = [];
  let loginLogsCurrentPage = 1;
  const LOGS_PER_PAGE = 8;
  const loginLogsTableBody = document.getElementById("loginLogsTableBody");
  const searchLoginLogs = document.getElementById("searchLoginLogs");
  const filterLoginStatus = document.getElementById("filterLoginStatus");
  const sortLoginLogs = document.getElementById("sortLoginLogs");

  async function loadLoginLogs() {
    loginLogsTableBody.innerHTML = Utils.renderTableSkeletons(6, 5);
    try {
      const res = await API.get("getLoginLogs");

      if (res.success && Array.isArray(res.data)) {
        loginLogsRaw = res.data;
        renderLoginLogs();
      } else {
        loginLogsTableBody.innerHTML = `<tr><td colspan="5" class="empty-state animate-fade-in">${Utils.escapeHtml(res.message || "ไม่สามารถโหลดประวัติการ Login ได้")}</td></tr>`;
      }
    } catch (e) {
      loginLogsTableBody.innerHTML = `<tr><td colspan="5" class="empty-state">เกิดข้อผิดพลาดในการโหลดข้อมูล</td></tr>`;
    }
  }

  function renderLoginLogs() {
    const q = (searchLoginLogs ? searchLoginLogs.value : "").toLowerCase().trim();
    const statusFilter = (filterLoginStatus ? filterLoginStatus.value : "ALL").toUpperCase();
    const sortOrder = (sortLoginLogs ? sortLoginLogs.value : "desc");

    let filtered = loginLogsRaw.filter(log => {
      const matchesSearch = !q ||
        (log.employeeId && log.employeeId.toLowerCase().includes(q)) ||
        (log.name && log.name.toLowerCase().includes(q)) ||
        (log.ip && log.ip.toLowerCase().includes(q));

      const isSuccess = log.status && log.status.toLowerCase().includes("success");
      const matchesStatus = statusFilter === "ALL" ||
        (statusFilter === "SUCCESS" && isSuccess) ||
        (statusFilter === "FAILED" && !isSuccess);

      return matchesSearch && matchesStatus;
    });

    filtered.sort((a, b) => {
      const dateA = Utils.parseDate(a.dateTime);
      const dateB = Utils.parseDate(b.dateTime);
      const timeA = dateA ? dateA.getTime() : 0;
      const timeB = dateB ? dateB.getTime() : 0;
      return sortOrder === "asc" ? timeA - timeB : timeB - timeA;
    });

    const totalPages = Math.ceil(filtered.length / LOGS_PER_PAGE) || 1;
    if (loginLogsCurrentPage > totalPages) loginLogsCurrentPage = totalPages;
    if (loginLogsCurrentPage < 1) loginLogsCurrentPage = 1;

    const startIdx = (loginLogsCurrentPage - 1) * LOGS_PER_PAGE;
    const pageItems = filtered.slice(startIdx, startIdx + LOGS_PER_PAGE);

    if (pageItems.length === 0) {
      loginLogsTableBody.innerHTML = `<tr><td colspan="5" class="empty-state animate-fade-in">${Utils.escapeHtml(tr("admin_loginlogs_empty", "ไม่พบบันทึกการเข้าใช้งาน"))}</td></tr>`;
      renderPaginationControls("loginLogsPagination", 1, 1, (p) => {});
      return;
    }

    loginLogsTableBody.innerHTML = pageItems.map((item, idx) => {
      const isSuccess = item.status && item.status.toLowerCase().includes("success");
      const statusBadge = isSuccess ?
        `<span class="badge badge-success">Success</span>` :
        `<span class="badge badge-danger">${Utils.escapeHtml(item.status)}</span>`;
      const delay = Math.min(idx * 0.03, 0.25);

      return `
        <tr class="animate-fade-in" style="animation-delay: ${delay}s;">
          <td>${Utils.escapeHtml(Utils.formatDateTime(item.dateTime))}</td>
          <td><strong>${Utils.escapeHtml(item.employeeId)}</strong></td>
          <td>${Utils.escapeHtml(item.name || '-')}</td>
          <td><code>${Utils.escapeHtml(item.ip || '127.0.0.1')}</code></td>
          <td>${statusBadge}</td>
        </tr>
      `;
    }).join("");

    renderPaginationControls("loginLogsPagination", loginLogsCurrentPage, totalPages, (newPage) => {
      loginLogsCurrentPage = newPage;
      renderLoginLogs();
    });
  }

  if (searchLoginLogs) {
    let timeout;
    searchLoginLogs.addEventListener("input", () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        loginLogsCurrentPage = 1;
        renderLoginLogs();
      }, 150);
    });
  }
  if (filterLoginStatus) filterLoginStatus.addEventListener("change", () => { loginLogsCurrentPage = 1; renderLoginLogs(); });
  if (sortLoginLogs) sortLoginLogs.addEventListener("change", () => { renderLoginLogs(); });

  let adminLogsRaw = [];
  let adminLogsCurrentPage = 1;
  const adminLogsTableBody = document.getElementById("adminLogsTableBody");
  const searchAdminLogs = document.getElementById("searchAdminLogs");
  const filterAdminAction = document.getElementById("filterAdminAction");
  const sortAdminLogs = document.getElementById("sortAdminLogs");

  async function loadAdminLogs() {
    adminLogsTableBody.innerHTML = Utils.renderTableSkeletons(6, 4);
    try {
      const res = await API.get("getAdminLogs");

      if (res.success && Array.isArray(res.data)) {
        adminLogsRaw = res.data;
        renderAdminLogs();
      } else {
        adminLogsTableBody.innerHTML = `<tr><td colspan="4" class="empty-state animate-fade-in">${Utils.escapeHtml(res.message || "ไม่สามารถโหลดบันทึกกิจกรรมได้")}</td></tr>`;
      }
    } catch (e) {
      adminLogsTableBody.innerHTML = `<tr><td colspan="4" class="empty-state">เกิดข้อผิดพลาดในการโหลดข้อมูล</td></tr>`;
    }
  }

  function renderAdminLogs() {
    const q = (searchAdminLogs ? searchAdminLogs.value : "").toLowerCase().trim();
    const actionFilter = (filterAdminAction ? filterAdminAction.value : "ALL").toUpperCase();
    const sortOrder = (sortAdminLogs ? sortAdminLogs.value : "desc");

    let filtered = adminLogsRaw.filter(log => {
      const matchesSearch = !q ||
        (log.adminId && log.adminId.toLowerCase().includes(q)) ||
        (log.detail && log.detail.toLowerCase().includes(q));

      const matchesAction = actionFilter === "ALL" ||
        (log.action && log.action.toUpperCase().includes(actionFilter));

      return matchesSearch && matchesAction;
    });

    filtered.sort((a, b) => {
      const dateA = Utils.parseDate(a.dateTime);
      const dateB = Utils.parseDate(b.dateTime);
      const timeA = dateA ? dateA.getTime() : 0;
      const timeB = dateB ? dateB.getTime() : 0;
      return sortOrder === "asc" ? timeA - timeB : timeB - timeA;
    });

    const totalPages = Math.ceil(filtered.length / LOGS_PER_PAGE) || 1;
    if (adminLogsCurrentPage > totalPages) adminLogsCurrentPage = totalPages;
    if (adminLogsCurrentPage < 1) adminLogsCurrentPage = 1;

    const startIdx = (adminLogsCurrentPage - 1) * LOGS_PER_PAGE;
    const pageItems = filtered.slice(startIdx, startIdx + LOGS_PER_PAGE);

    if (pageItems.length === 0) {
      adminLogsTableBody.innerHTML = `<tr><td colspan="4" class="empty-state animate-fade-in">${Utils.escapeHtml(tr("admin_adminlogs_empty", "ไม่พบบันทึกกิจกรรมของแอดมิน"))}</td></tr>`;
      renderPaginationControls("adminLogsPagination", 1, 1, (p) => {});
      return;
    }

    adminLogsTableBody.innerHTML = pageItems.map((item, idx) => {
      const delay = Math.min(idx * 0.03, 0.25);
      return `
        <tr class="animate-fade-in" style="animation-delay: ${delay}s;">
          <td>${Utils.escapeHtml(Utils.formatDateTime(item.dateTime))}</td>
          <td><strong>${Utils.escapeHtml(item.adminId)}</strong></td>
          <td><span class="badge badge-primary">${Utils.escapeHtml(item.action)}</span></td>
          <td>${Utils.escapeHtml(item.detail)}</td>
        </tr>
      `;
    }).join("");

    renderPaginationControls("adminLogsPagination", adminLogsCurrentPage, totalPages, (newPage) => {
      adminLogsCurrentPage = newPage;
      renderAdminLogs();
    });
  }

  if (searchAdminLogs) {
    let timeout;
    searchAdminLogs.addEventListener("input", () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        adminLogsCurrentPage = 1;
        renderAdminLogs();
      }, 150);
    });
  }
  if (filterAdminAction) filterAdminAction.addEventListener("change", () => { adminLogsCurrentPage = 1; renderAdminLogs(); });
  if (sortAdminLogs) sortAdminLogs.addEventListener("change", () => { renderAdminLogs(); });

  // Pagination Builder Helper
  function renderPaginationControls(containerId, currentPage, totalPages, onPageClick) {
    const container = document.getElementById(containerId);
    if (!container) return;

    let html = `
      <span>${Utils.escapeHtml(tr("admin_page_info", `หน้า ${currentPage} จาก ${totalPages}`, { current: currentPage, total: totalPages }))}</span>
      <div class="pagination-controls">
        <button class="pagination-btn" ${currentPage === 1 ? 'disabled' : ''} id="${containerId}_prev">${Utils.escapeHtml(tr("admin_page_prev", "« ก่อนหน้า"))}</button>
    `;

    for (let p = 1; p <= totalPages; p++) {
      if (totalPages > 6 && Math.abs(p - currentPage) > 2 && p !== 1 && p !== totalPages) {
        if (p === 2 || p === totalPages - 1) html += `<span>...</span>`;
        continue;
      }
      html += `<button class="pagination-btn ${p === currentPage ? 'active' : ''}" data-page="${p}">${p}</button>`;
    }

    html += `
        <button class="pagination-btn" ${currentPage === totalPages ? 'disabled' : ''} id="${containerId}_next">${Utils.escapeHtml(tr("admin_page_next", "ถัดไป »"))}</button>
      </div>
    `;

    container.innerHTML = html;

    const prevBtn = document.getElementById(`${containerId}_prev`);
    const nextBtn = document.getElementById(`${containerId}_next`);
    if (prevBtn) prevBtn.addEventListener("click", () => onPageClick(currentPage - 1));
    if (nextBtn) nextBtn.addEventListener("click", () => onPageClick(currentPage + 1));

    container.querySelectorAll(".pagination-btn[data-page]").forEach(btn => {
      btn.addEventListener("click", () => {
        onPageClick(Number(btn.getAttribute("data-page")));
      });
    });
  }

  // ============================================================================
  // YOUTUBE VIDEOS MANAGEMENT (3 SLOTS)
  // ============================================================================
  let currentAdminVideos = [];

  async function loadAdminVideos() {
    try {
      const cached = localStorage.getItem("emp_portal_youtube_videos");
      if (cached) {
        currentAdminVideos = JSON.parse(cached);
      }
    } catch (e) {}

    if (!currentAdminVideos || currentAdminVideos.length === 0) {
      currentAdminVideos = CONFIG.YOUTUBE_VIDEOS || [];
    }

    try {
      const res = await API.get("getVideos", { all: "true" });
      if (res.success && Array.isArray(res.data) && res.data.length > 0) {
        currentAdminVideos = res.data;
        localStorage.setItem("emp_portal_youtube_videos", JSON.stringify(res.data));
      }
    } catch (e) {}

    const v1 = currentAdminVideos[0] || (CONFIG.YOUTUBE_VIDEOS && CONFIG.YOUTUBE_VIDEOS[0]) || {};
    const v2 = currentAdminVideos[1] || (CONFIG.YOUTUBE_VIDEOS && CONFIG.YOUTUBE_VIDEOS[1]) || {};
    const v3 = currentAdminVideos[2] || (CONFIG.YOUTUBE_VIDEOS && CONFIG.YOUTUBE_VIDEOS[2]) || {};

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val;
    };

    setVal("adminVidTitle1", v1.title || "");
    setVal("adminVidTitleMy1", v1.titleMy || "");
    setVal("adminVidUrl1", v1.url || "");
    setVal("adminVidCat1", v1.category || "");
    setVal("adminVidCatMy1", v1.categoryMy || "");
    setVal("adminVidDesc1", v1.description || "");
    setVal("adminVidDescMy1", v1.descriptionMy || "");

    setVal("adminVidTitle2", v2.title || "");
    setVal("adminVidTitleMy2", v2.titleMy || "");
    setVal("adminVidUrl2", v2.url || "");
    setVal("adminVidCat2", v2.category || "");
    setVal("adminVidCatMy2", v2.categoryMy || "");
    setVal("adminVidDesc2", v2.description || "");
    setVal("adminVidDescMy2", v2.descriptionMy || "");

    setVal("adminVidTitle3", v3.title || "");
    setVal("adminVidTitleMy3", v3.titleMy || "");
    setVal("adminVidUrl3", v3.url || "");
    setVal("adminVidCat3", v3.category || "");
    setVal("adminVidCatMy3", v3.categoryMy || "");
    setVal("adminVidDesc3", v3.description || "");
    setVal("adminVidDescMy3", v3.descriptionMy || "");
  }

  window.saveAdminVideos = async function() {
    const videosForm = document.getElementById("adminVideosForm");
    if (videosForm && !videosForm.reportValidity()) return; // ปุ่มเรียกผ่าน onclick จึงต้องตรวจฟอร์มเอง

    const defaultCats = ["แนะนำองค์กร", "คู่มือการใช้งาน", "ความปลอดภัย"];
    const newVideos = [1, 2, 3].map((slot) => ({
      id: `yt-${slot}`,
      title: document.getElementById(`adminVidTitle${slot}`)?.value.trim() || `วิดีโอช่องที่ ${slot}`,
      titleMy: document.getElementById(`adminVidTitleMy${slot}`)?.value.trim() || "",
      url: document.getElementById(`adminVidUrl${slot}`)?.value.trim() || "",
      category: document.getElementById(`adminVidCat${slot}`)?.value.trim() || defaultCats[slot - 1],
      categoryMy: document.getElementById(`adminVidCatMy${slot}`)?.value.trim() || "",
      description: document.getElementById(`adminVidDesc${slot}`)?.value.trim() || "",
      descriptionMy: document.getElementById(`adminVidDescMy${slot}`)?.value.trim() || "",
      order: slot,
      status: "Active"
    }));

    const badIdx = newVideos.findIndex(v => !Utils.extractYouTubeId(v.url));
    if (badIdx !== -1) {
      Utils.showToast(`ลิงก์ YouTube ช่องที่ ${badIdx + 1} ไม่ถูกต้อง`, "warning");
      return;
    }

    const saveBtn = document.querySelector(".admin-videos-save-btn");
    const originalBtnHtml = saveBtn ? saveBtn.innerHTML : "";
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.innerHTML = `<span class="spinner" style="width: 18px; height: 18px; border-width: 2px;"></span> ${Utils.escapeHtml(tr("admin_saving", "กำลังบันทึกข้อมูล..."))}`;
    }

    try {
      const user = Auth.getUser();
      const currentAdminId = user ? user.employeeId : adminId;
      const res = await API.post("updateVideos", {
        videos: newVideos,
        adminId: currentAdminId
      });

      if (res && res.success) {
        currentAdminVideos = newVideos;
        localStorage.setItem("emp_portal_youtube_videos", JSON.stringify(newVideos));
        Utils.showToast(res.message || "บันทึกการตั้งค่าวิดีโอ YouTube ทั้ง 3 ช่องสำเร็จ!", "success");
      } else {
        Utils.showToast((res && res.message) || "บันทึกล้มเหลว: สิทธิ์ไม่เพียงพอหรือเซิร์ฟเวอร์ขัดข้อง", "danger");
      }
    } catch (e) {
      Utils.showToast("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ ยังไม่ได้บันทึกข้อมูล", "danger");
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = originalBtnHtml;
        if (typeof I18n !== "undefined" && saveBtn.dataset.i18n) {
          saveBtn.textContent = I18n.t(saveBtn.dataset.i18n);
        }
      }
    }
  };

  // ============================================================================
  // DATABASE TOOLS (Ensure Sheets, Migrate Schema, Setup Seed Data)
  // ============================================================================
  window.runEnsureSheets = async function() {
    const btn = document.getElementById("btnEnsureSheets");
    if (btn) btn.disabled = true;
    Utils.showToast("กำลังตรวจสอบชีตทั้งหมดใน Google Sheets...", "info");
    try {
      const res = await API.post("ensureSheets", { adminId });
      if (res && res.success) {
        Utils.showToast(res.message || "ตรวจสอบชีตเรียบร้อยแล้ว", "success");
        loadDashboardStats();
      } else {
        Utils.showToast((res && res.message) || "เกิดข้อผิดพลาดในการตรวจสอบชีต", "danger");
      }
    } catch (e) {
      Utils.showToast("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", "danger");
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  window.runMigrateSchema = async function() {
    const btn = document.getElementById("btnMigrateSchema");
    if (btn) btn.disabled = true;
    Utils.showToast("กำลังตรวจสอบและอัปเดตโครงสร้างคอลัมน์...", "info");
    try {
      const res = await API.post("migrateSchema", { adminId });
      if (res && res.success) {
        Utils.showToast(res.message || "อัปเดตโครงสร้างคอลัมน์เรียบร้อย", "success");
      } else {
        Utils.showToast((res && res.message) || "เกิดข้อผิดพลาด", "danger");
      }
    } catch (e) {
      Utils.showToast("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", "danger");
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  window.runSetupDatabase = async function() {
    if (!confirm(tr("admin_confirm_seed_db", "คุณต้องการสร้างตารางฐานข้อมูลและใส่ข้อมูลเริ่มต้น (Seed Data) ใช่หรือไม่? (ฟังก์ชันนี้จะไม่ลบชีตที่มีอยู่แล้ว)"))) {
      return;
    }
    const btn = document.getElementById("btnSetupDatabase");
    if (btn) btn.disabled = true;
    Utils.showToast("กำลังสร้างฐานข้อมูลเริ่มต้น...", "info");
    try {
      const res = await API.post("setupDatabase", { adminId });
      if (res && res.success) {
        Utils.showToast(res.message || "สร้างฐานข้อมูลเริ่มต้นเรียบร้อยแล้ว", "success");
        loadDashboardStats();
      } else {
        Utils.showToast((res && res.message) || "เกิดข้อผิดพลาด", "danger");
      }
    } catch (e) {
      Utils.showToast("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", "danger");
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  // ============================================================================
  // ONESIGNAL PUSH CONFIGURATION & AUTO-ARCHIVE LOGS
  // ============================================================================
  let archiveTriggerEnabled = false;
  let lastPushConfig = null;
  let lastArchiveStatus = null;

  async function loadSystemSettings() {
    loadPushConfig();
    loadArchiveStatus();
  }

  function renderPushConfigUI(res) {
    if (!res) return;
    const badge = document.getElementById("pushStatusBadge");
    const keyHint = document.getElementById("pushApiKeyHint");
    if (keyHint) keyHint.style.display = res.hasApiKey ? "block" : "none";
    if (badge) {
      if (res.configured) {
        badge.className = "badge badge-success";
        badge.innerText = tr("admin_push_status_ok", "เชื่อมต่อแล้ว");
      } else {
        badge.className = "badge badge-secondary";
        badge.innerText = tr("admin_push_status_none", "ยังไม่ตั้งค่า");
      }
    }
  }

  async function loadPushConfig() {
    try {
      const res = await API.get("getPushConfig");
      if (!res || !res.success) return;
      lastPushConfig = res;

      const appIdEl = document.getElementById("pushAppId");
      const urlEl = document.getElementById("pushPortalUrl");
      if (appIdEl && res.appId) appIdEl.value = res.appId;
      if (urlEl) {
        urlEl.value = res.portalUrl || window.location.href.replace(/\/admin\.html.*$/i, "/");
      }
      renderPushConfigUI(res);
    } catch (e) {}
  }

  const pushConfigForm = document.getElementById("pushConfigForm");
  if (pushConfigForm) {
    pushConfigForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btnSavePushConfig");
      const origHtml = btn ? btn.innerHTML : "";
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<span class="spinner" style="width: 16px; height: 16px; border-width: 2px;"></span> ${Utils.escapeHtml(tr("admin_saving", "กำลังบันทึกข้อมูล..."))}`;
      }
      try {
        const res = await API.post("savePushConfig", {
          appId: document.getElementById("pushAppId").value.trim(),
          restApiKey: document.getElementById("pushRestApiKey").value.trim(),
          portalUrl: document.getElementById("pushPortalUrl").value.trim(),
          adminId
        });
        if (res && res.success) {
          Utils.showToast(res.message || "บันทึกการตั้งค่า OneSignal สำเร็จ", "success");
          document.getElementById("pushRestApiKey").value = "";
          try { sessionStorage.removeItem("emp_onesignal_app_id"); } catch (err) {}
          lastPushConfig = res;
          renderPushConfigUI(res);
        } else {
          Utils.showToast((res && res.message) || "บันทึกการตั้งค่าไม่สำเร็จ", "danger");
        }
      } catch (err) {
        Utils.showToast(tr("error_connect", "เกิดข้อผิดพลาดในการเชื่อมต่อ"), "danger");
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = origHtml;
          if (typeof I18n !== "undefined" && btn.dataset.i18n) {
            btn.textContent = I18n.t(btn.dataset.i18n);
          }
        }
      }
    });
  }

  window.runTestPush = async function() {
    const btn = document.getElementById("btnTestPush");
    if (btn) btn.disabled = true;
    try {
      const res = await API.post("testPushNotification", { adminId });
      if (res && res.success) {
        Utils.showToast(res.message || "ส่ง Push ทดสอบสำเร็จ", "success");
      } else {
        Utils.showToast((res && res.message) || "ส่ง Push ทดสอบไม่สำเร็จ", "danger");
      }
    } catch (e) {
      Utils.showToast(tr("error_connect", "เกิดข้อผิดพลาดในการเชื่อมต่อ"), "danger");
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  function renderArchiveStatusUI(res) {
    if (!res) return;
    archiveTriggerEnabled = Boolean(res.triggerEnabled);

    const badge = document.getElementById("archiveTriggerBadge");
    const btnToggle = document.getElementById("btnToggleArchiveTrigger");
    const lastInfoEl = document.getElementById("archiveLastInfo");

    if (badge) {
      if (archiveTriggerEnabled) {
        badge.className = "badge badge-success";
        badge.innerText = tr("admin_archive_status_on", "เปิด Auto-Archive รายเดือนแล้ว");
      } else {
        badge.className = "badge badge-secondary";
        badge.innerText = tr("admin_archive_status_off", "ยังไม่เปิด Auto-Archive");
      }
    }
    if (btnToggle) {
      btnToggle.className = archiveTriggerEnabled ? "btn btn-warning btn-sm" : "btn btn-primary btn-sm";
      btnToggle.innerText = archiveTriggerEnabled
        ? tr("admin_archive_disable", "⏸️ ปิด Auto-Archive รายเดือน")
        : tr("admin_archive_enable", "⏰ เปิด Auto-Archive รายเดือน");
    }
    if (lastInfoEl) {
      if (res.lastRun) {
        lastInfoEl.style.display = "block";
        lastInfoEl.innerText = `${res.lastRun} — ${res.lastSummary || ""}`;
      } else {
        lastInfoEl.style.display = "none";
      }
    }
  }

  async function loadArchiveStatus() {
    try {
      const res = await API.get("getArchiveStatus");
      if (!res || !res.success) return;
      lastArchiveStatus = res;
      const retentionEl = document.getElementById("archiveRetentionSelect");
      if (retentionEl && res.retentionMonths) {
        setSelectValue("archiveRetentionSelect", String(res.retentionMonths), "6");
      }
      renderArchiveStatusUI(res);
    } catch (e) {}
  }

  window.runArchiveNow = async function() {
    const months = Number(document.getElementById("archiveRetentionSelect")?.value || 6);
    if (!confirm(tr("admin_archive_confirm", `ย้าย LoginLog และ LogAdmin ที่เก่ากว่า ${months} เดือนไปเก็บในชีต Archive ใช่หรือไม่?`, { m: months }))) {
      return;
    }
    const btn = document.getElementById("btnArchiveNow");
    if (btn) btn.disabled = true;
    try {
      const res = await API.post("archiveLogsNow", { months, adminId });
      if (res && res.success) {
        Utils.showToast(res.message || "ย้าย Log เก่าเรียบร้อยแล้ว", "success");
        loadArchiveStatus();
      } else {
        Utils.showToast((res && res.message) || "ไม่สามารถ Archive Log ได้", "danger");
      }
    } catch (e) {
      Utils.showToast(tr("error_connect", "เกิดข้อผิดพลาดในการเชื่อมต่อ"), "danger");
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  window.toggleArchiveTrigger = async function() {
    const btn = document.getElementById("btnToggleArchiveTrigger");
    const months = Number(document.getElementById("archiveRetentionSelect")?.value || 6);
    if (btn) btn.disabled = true;
    try {
      const res = await API.post("toggleArchiveTrigger", { enable: !archiveTriggerEnabled, months, adminId });
      if (res && res.success) {
        Utils.showToast(res.message || "อัปเดตสถานะ Auto-Archive สำเร็จ", "success");
        loadArchiveStatus();
      } else {
        Utils.showToast((res && res.message) || "ไม่สามารถตั้งค่า Trigger ได้", "danger");
      }
    } catch (e) {
      Utils.showToast(tr("error_connect", "เกิดข้อผิดพลาดในการเชื่อมต่อ"), "danger");
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  window.addEventListener("langchange", () => {
    if (toggleImageUrlInput && imageUrlWrapper) {
      const isHidden = imageUrlWrapper.style.display === "none";
      toggleImageUrlInput.innerText = isHidden
        ? tr("admin_news_img_url_show", "🔗 หรือระบุ URL รูปภาพโดยตรง")
        : tr("admin_news_img_url_hide", "▲ ซ่อนการระบุ URL รูปภาพ");
    }
    if (adminNewsList.length > 0) renderAdminNews();
    if (adminAppsList.length > 0) renderAdminApps();
    if (adminUsersList.length > 0) renderAdminUsers();
    if (adminContactsList.length > 0) renderAdminContacts();
    if (loginLogsRaw.length > 0) renderLoginLogs();
    if (adminLogsRaw.length > 0) renderAdminLogs();
    const matrixModal = document.getElementById("appDeptMatrixModal");
    if (matrixModal && matrixModal.classList.contains("show")) renderAppDeptMatrix();
    if (lastPushConfig) renderPushConfigUI(lastPushConfig);
    if (lastArchiveStatus) renderArchiveStatusUI(lastArchiveStatus);
  });

  // Initial Load
  loadDashboardStats();
  loadSystemSettings();
});