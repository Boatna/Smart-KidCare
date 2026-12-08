document.addEventListener("DOMContentLoaded", () => {
  Utils.setupNavbar();
  Utils.initModals();

  const tr = (k, fb, vars) => (typeof I18n !== "undefined" ? I18n.t(k, vars) : fb);
  const pick = (obj, thKey, myKey) => (typeof I18n !== "undefined" ? I18n.pick(obj, thKey, myKey) : (obj && obj[thKey]) || "");
  const catLabel = (c) => (typeof I18n !== "undefined" ? I18n.tCategory(c) : (c || "General"));

  const NEWS_PER_PAGE = 6;
  let newsList = [];
  let currentCategory = "ALL";
  let searchQuery = "";
  let currentPage = 1;
  let activeDetailNewsId = null;

  const newsGrid = document.getElementById("newsGrid");
  const newsPagination = document.getElementById("newsPagination");
  const searchInput = document.getElementById("searchNews");
  const categoryFilters = document.querySelectorAll(".filter-btn");

  let youtubeVideos = [];
  let carouselIndex = 0;
  let carouselSlides = [];
  let carouselTimer = null;
  const carouselTrack = document.getElementById("carouselTrack");
  const carouselDots = document.getElementById("carouselDots");
  const carouselPrevBtn = document.getElementById("carouselPrevBtn");
  const carouselNextBtn = document.getElementById("carouselNextBtn");
  const carouselCounter = document.getElementById("carouselCounter");
  const carouselSection = document.getElementById("newsCarouselSection");

  function initCarousel(items, preserveIndex = false) {
    if (!carouselTrack || !items || items.length === 0) {
      if (carouselSection) carouselSection.style.display = "none";
      return;
    }

    const todayNews = items.filter(n => Utils.isToday(n.publishDate));

    if (todayNews.length >= 2) {
      carouselSlides = todayNews.slice(0, 5);
    } else {
      const otherNews = items.filter(n => !Utils.isToday(n.publishDate));
      carouselSlides = [...todayNews, ...otherNews].slice(0, 5);
    }

    if (carouselSlides.length === 0) {
      if (carouselSection) carouselSection.style.display = "none";
      return;
    }

    if (carouselSection) carouselSection.style.display = "block";
    carouselIndex = preserveIndex
      ? Math.max(0, Math.min(carouselIndex, carouselSlides.length - 1))
      : 0;
    carouselTrack.innerHTML = carouselSlides.map((item, idx) => {
      const isTodayItem = Utils.isToday(item.publishDate);
      const rawImgUrl = item.imageUrl || "";
      const safeRawImg = Utils.safeUrl(rawImgUrl);
      const cleanImgInput = (safeRawImg && safeRawImg !== "#") ? safeRawImg : "";
      const imgUrl = Utils.formatDriveImageUrl(cleanImgInput) || "https://images.unsplash.com/photo-1497215728101-856f4ea42174?auto=format&fit=crop&w=1200&q=80";
      const catClass = getCategoryBadgeClass(item.category);
      const itemTitle = pick(item, "title", "titleMy");
      const itemDetail = pick(item, "detail", "detailMy");

      return `
        <div class="carousel-slide ${idx === 0 ? 'active' : ''}" data-index="${idx}" data-id="${Utils.escapeHtml(item.id)}" onclick="openNewsDetail(this.dataset.id)">
          <div class="carousel-slide-content">
            <div class="carousel-slide-meta">
              <span class="badge ${catClass}">${Utils.escapeHtml(catLabel(item.category))}</span>
              ${isTodayItem ? `<span class="badge badge-today">${Utils.escapeHtml(tr("news_carousel_today", "🔥 ข่าววันนี้"))}</span>` : ''}
              <span class="carousel-date">
                ${Utils.getIcon('calendar')}
                <span>${Utils.escapeHtml(Utils.formatDate(item.publishDate))}</span>
              </span>
            </div>
            <h2 class="carousel-slide-title">${Utils.escapeHtml(itemTitle)}</h2>
            <p class="carousel-slide-desc">${Utils.escapeHtml(itemDetail)}</p>
            <div class="carousel-slide-action">
              <span class="btn btn-primary btn-carousel-read">
                <span>${Utils.escapeHtml(tr("news_carousel_read", "อ่านรายละเอียดข่าวนี้"))}</span>
                <span>→</span>
              </span>
            </div>
          </div>
          <div class="carousel-slide-media">
            <img src="${Utils.escapeHtml(imgUrl)}" alt="${Utils.escapeHtml(itemTitle)}" class="carousel-slide-img" loading="lazy" data-raw="${Utils.escapeHtml(rawImgUrl)}" onerror="Utils.handleImageError(this, this.dataset.raw)">
            <div class="carousel-slide-media-overlay"></div>
          </div>
        </div>
      `;
    }).join("");
    if (carouselDots) {
      carouselDots.innerHTML = carouselSlides.map((_, idx) => `
        <button class="carousel-dot ${idx === 0 ? 'active' : ''}" data-index="${idx}" aria-label="สไลด์ที่ ${idx + 1}"></button>
      `).join("");

      carouselDots.querySelectorAll(".carousel-dot").forEach(dot => {
        dot.addEventListener("click", (e) => {
          e.stopPropagation();
          const targetIdx = parseInt(dot.getAttribute("data-index"), 10);
          goToSlide(targetIdx);
          startCarouselAutoPlay();
        });
      });
    }

    const multiSlide = carouselSlides.length > 1;
    const controlsWrap = document.querySelector(".carousel-controls");
    if (controlsWrap) controlsWrap.style.display = multiSlide ? "flex" : "none";
    if (carouselFloatPrev) carouselFloatPrev.style.display = multiSlide ? "" : "none";
    if (carouselFloatNext) carouselFloatNext.style.display = multiSlide ? "" : "none";
    if (carouselDots) carouselDots.style.display = multiSlide ? "flex" : "none";

    updateSlidePosition();
    startCarouselAutoPlay();
    setupCarouselTouch();
  }

  function updateSlidePosition() {
    if (!carouselTrack || carouselSlides.length === 0) return;

    carouselTrack.style.transform = `translateX(-${carouselIndex * 100}%)`;

    if (carouselDots) {
      const dots = carouselDots.querySelectorAll(".carousel-dot");
      dots.forEach((dot, idx) => {
        dot.classList.toggle("active", idx === carouselIndex);
      });
    }

    if (carouselCounter) {
      carouselCounter.innerText = `${carouselIndex + 1} / ${carouselSlides.length}`;
    }
  }

  function goToSlide(index) {
    if (carouselSlides.length <= 1) return;
    if (index < 0) {
      carouselIndex = carouselSlides.length - 1;
    } else if (index >= carouselSlides.length) {
      carouselIndex = 0;
    } else {
      carouselIndex = index;
    }
    updateSlidePosition();
  }

  function nextSlide() {
    goToSlide(carouselIndex + 1);
  }

  function prevSlide() {
    goToSlide(carouselIndex - 1);
  }

  function startCarouselAutoPlay() {
    stopCarouselAutoPlay();
    if (carouselSlides.length > 1) {
      carouselTimer = setInterval(nextSlide, 5000);
    }
  }

  function stopCarouselAutoPlay() {
    if (carouselTimer) {
      clearInterval(carouselTimer);
      carouselTimer = null;
    }
  }

  const carouselFloatPrev = document.getElementById("carouselFloatPrev");
  const carouselFloatNext = document.getElementById("carouselFloatNext");

  if (carouselPrevBtn) {
    carouselPrevBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      prevSlide();
      startCarouselAutoPlay();
    });
  }

  if (carouselNextBtn) {
    carouselNextBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      nextSlide();
      startCarouselAutoPlay();
    });
  }

  if (carouselFloatPrev) {
    carouselFloatPrev.addEventListener("click", (e) => {
      e.stopPropagation();
      prevSlide();
      startCarouselAutoPlay();
    });
  }

  if (carouselFloatNext) {
    carouselFloatNext.addEventListener("click", (e) => {
      e.stopPropagation();
      nextSlide();
      startCarouselAutoPlay();
    });
  }

  const canHover = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (carouselSection && canHover) {
    carouselSection.addEventListener("mouseenter", stopCarouselAutoPlay);
    carouselSection.addEventListener("mouseleave", startCarouselAutoPlay);
  }

  function setupCarouselTouch() {
    if (!carouselTrack || carouselTrack.dataset.touchBound === "1") return;
    carouselTrack.dataset.touchBound = "1";
    let touchStartX = 0;
    let touchStartY = 0;
    let touchEndX = 0;
    let touchEndY = 0;

    carouselTrack.addEventListener("touchstart", (e) => {
      touchStartX = e.changedTouches[0].screenX;
      touchStartY = e.changedTouches[0].screenY;
      stopCarouselAutoPlay();
    }, { passive: true });

    carouselTrack.addEventListener("touchend", (e) => {
      touchEndX = e.changedTouches[0].screenX;
      touchEndY = e.changedTouches[0].screenY;
      handleSwipe();
      startCarouselAutoPlay();
    }, { passive: true });

    function handleSwipe() {
      const deltaX = touchEndX - touchStartX;
      const deltaY = touchEndY - touchStartY;
      if (Math.abs(deltaX) > 40 && Math.abs(deltaX) > Math.abs(deltaY) * 1.3) {
        if (deltaX < 0) {
          nextSlide();
        } else {
          prevSlide();
        }
      }
    }
  }

  document.addEventListener("keydown", (e) => {
    if (document.activeElement && ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    if (document.querySelector(".modal-backdrop.show")) return;
    if (e.key === "ArrowLeft") {
      prevSlide();
      startCarouselAutoPlay();
    }
    if (e.key === "ArrowRight") {
      nextSlide();
      startCarouselAutoPlay();
    }
  });

  function openNewsFromQuery() {
    try {
      const params = new URLSearchParams(window.location.search);
      const newsId = params.get("newsId");
      if (!newsId) return;
      if (newsList.some(item => String(item.id) === String(newsId))) {
        window.openNewsDetail(newsId);
      }
      params.delete("newsId");
      const qs = params.toString();
      history.replaceState(null, "", window.location.pathname + (qs ? "?" + qs : "") + window.location.hash);
    } catch (e) {}
  }

  async function loadNews() {
    newsGrid.innerHTML = Utils.renderNewsSkeletons(6);

    try {
      const res = await API.get("getNews");

      if (res.success && Array.isArray(res.data)) {
        newsList = res.data;
        initCarousel(newsList);
        renderNews();
        openNewsFromQuery();
      } else {
        showError(res.message || tr("news_fetch_error", "ไม่สามารถดึงข้อมูลข่าวสารได้"));
      }
    } catch (e) {
      showError(tr("error_load", "เกิดข้อผิดพลาดในการโหลดข้อมูล"));
    }
  }

  function scrollToNewsTop() {
    const target = document.querySelector(".portal-main .filter-bar") || newsGrid;
    if (!target) return;
    const header = document.querySelector(".navbar");
    const offset = (header ? header.offsetHeight : 64) + 16;
    const top = target.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  function renderNewsPagination(totalPages, startNum, endNum, totalItems) {
    if (!newsPagination) return;
    if (totalPages <= 1 || totalItems === 0) {
      newsPagination.style.display = "none";
      newsPagination.innerHTML = "";
      return;
    }

    newsPagination.style.display = "flex";
    const summaryText = tr("news_pagination_summary", `แสดง ${startNum}–${endNum} จาก ${totalItems} ข่าวสาร`, {
      start: startNum,
      end: endNum,
      total: totalItems
    });
    const pageInfoText = tr("admin_page_info", `หน้า ${currentPage} จาก ${totalPages}`, {
      current: currentPage,
      total: totalPages
    });

    let buttonsHtml = `
      <button type="button" class="pagination-btn" data-news-page="${currentPage - 1}" ${currentPage === 1 ? "disabled" : ""}>
        ${Utils.escapeHtml(tr("admin_page_prev", "« ก่อนหน้า"))}
      </button>
    `;

    for (let p = 1; p <= totalPages; p++) {
      if (totalPages > 6 && Math.abs(p - currentPage) > 1 && p !== 1 && p !== totalPages) {
        if (p === 2 || p === totalPages - 1) {
          buttonsHtml += `<span class="news-pagination-ellipsis" aria-hidden="true">…</span>`;
        }
        continue;
      }
      buttonsHtml += `<button type="button" class="pagination-btn ${p === currentPage ? "active" : ""}" data-news-page="${p}" ${p === currentPage ? 'aria-current="page"' : ""}>${p}</button>`;
    }

    buttonsHtml += `
      <button type="button" class="pagination-btn" data-news-page="${currentPage + 1}" ${currentPage === totalPages ? "disabled" : ""}>
        ${Utils.escapeHtml(tr("admin_page_next", "ถัดไป »"))}
      </button>
    `;

    newsPagination.innerHTML = `
      <div class="news-pagination-info">
        <span>${Utils.escapeHtml(summaryText)}</span>
        <span class="news-pagination-sep" aria-hidden="true">·</span>
        <span>${Utils.escapeHtml(pageInfoText)}</span>
      </div>
      <div class="pagination-controls">${buttonsHtml}</div>
    `;

    newsPagination.querySelectorAll(".pagination-btn[data-news-page]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextPage = Number(btn.getAttribute("data-news-page"));
        if (!Number.isFinite(nextPage) || nextPage < 1 || nextPage > totalPages || nextPage === currentPage) return;
        currentPage = nextPage;
        renderNews(true);
      });
    });
  }

  function renderNews(shouldScroll = false) {
    let filtered = newsList.filter(item => {
      const matchesCat = currentCategory === "ALL" || (item.category && item.category.trim().toUpperCase() === currentCategory.trim().toUpperCase());
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q ||
        (item.title && item.title.toLowerCase().includes(q)) ||
        (item.titleMy && item.titleMy.toLowerCase().includes(q)) ||
        (item.detail && item.detail.toLowerCase().includes(q)) ||
        (item.detailMy && item.detailMy.toLowerCase().includes(q));

      return matchesCat && matchesSearch;
    });

    if (filtered.length === 0) {
      newsGrid.innerHTML = `
        <div class="empty-state animate-fade-in" style="grid-column: 1 / -1;">
          <div class="empty-state-icon">📰</div>
          <h3>${Utils.escapeHtml(tr("news_empty_title", "ไม่พบข่าวสารที่ค้นหา"))}</h3>
          <p class="empty-state-text">${Utils.escapeHtml(tr("news_empty_desc", "ลองเปลี่ยนคำค้นหาหรือตัวกรองหมวดหมู่อีกครั้ง"))}</p>
        </div>
      `;
      renderNewsPagination(1, 0, 0, 0);
      return;
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / NEWS_PER_PAGE));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const startIdx = (currentPage - 1) * NEWS_PER_PAGE;
    const pageItems = filtered.slice(startIdx, startIdx + NEWS_PER_PAGE);

    newsGrid.innerHTML = pageItems.map((item, index) => {
      const rawImgUrl = item.imageUrl || "";
      const safeRawImg = Utils.safeUrl(rawImgUrl);
      const cleanImgInput = (safeRawImg && safeRawImg !== "#") ? safeRawImg : "";
      const imgUrl = Utils.formatDriveImageUrl(cleanImgInput) || "https://images.unsplash.com/photo-1497215728101-856f4ea42174?auto=format&fit=crop&w=1200&q=80";
      const catClass = getCategoryBadgeClass(item.category);
      const isTodayItem = Utils.isToday(item.publishDate);
      const delay = Math.min(index * 0.05, 0.4);
      const itemTitle = pick(item, "title", "titleMy");
      const itemDetail = pick(item, "detail", "detailMy");

      return `
        <article class="news-card animate-slide-up" style="animation-delay: ${delay}s;" data-id="${Utils.escapeHtml(item.id)}" onclick="openNewsDetail(this.dataset.id)">
          <div class="news-card-img-wrapper">
            <span class="badge ${catClass} news-card-badge">${Utils.escapeHtml(catLabel(item.category))}</span>
            ${isTodayItem ? `<span class="badge badge-today news-card-badge-today">${Utils.escapeHtml(tr("news_today_badge", "🔥 วันนี้"))}</span>` : ''}
            <img src="${Utils.escapeHtml(imgUrl)}" alt="${Utils.escapeHtml(itemTitle)}" class="news-card-img" loading="lazy" data-raw="${Utils.escapeHtml(rawImgUrl)}" onerror="Utils.handleImageError(this, this.dataset.raw)">
          </div>
          <div class="news-card-body">
            <div class="news-card-date">
              ${Utils.getIcon('calendar')}
              <span>${Utils.escapeHtml(Utils.formatDate(item.publishDate))}</span>
            </div>
            <h3 class="news-card-title">${Utils.escapeHtml(itemTitle)}</h3>
            <p class="news-card-desc">${Utils.escapeHtml(itemDetail)}</p>
            <div class="news-card-footer">
              <span>${Utils.escapeHtml(tr("news_read_more", "อ่านรายละเอียด"))}</span>
              <span style="transition: transform 0.2s ease;">→</span>
            </div>
          </div>
        </article>
      `;
    }).join("");

    renderNewsPagination(totalPages, startIdx + 1, startIdx + pageItems.length, filtered.length);
    if (shouldScroll) {
      scrollToNewsTop();
    }
  }

  function getCategoryBadgeClass(cat) {
    switch (String(cat).toUpperCase()) {
      case "ANNOUNCEMENT": return "badge-primary";
      case "ACTIVITY": return "badge-success";
      case "PRODUCTION": return "badge-warning";
      case "HR": return "badge-secondary";
      default: return "badge-primary";
    }
  }

  function showError(msg) {
    if (carouselSection) carouselSection.style.display = "none";
    newsGrid.innerHTML = `
      <div class="empty-state animate-fade-in" style="grid-column: 1 / -1;">
        <div class="empty-state-icon">⚠️</div>
        <h3>${Utils.escapeHtml(tr("error_title", "เกิดข้อผิดพลาด"))}</h3>
        <p class="empty-state-text">${Utils.escapeHtml(msg)}</p>
        <button class="btn btn-secondary btn-sm" onclick="location.reload()" style="margin-top: 1rem;">${Utils.escapeHtml(tr("btn_retry", "ลองใหม่อีกครั้ง"))}</button>
      </div>
    `;
  }

  let searchTimeout;
  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => {
        searchQuery = e.target.value;
        currentPage = 1;
        renderNews(false);
      }, 150);
    });
  }

  categoryFilters.forEach(btn => {
    btn.addEventListener("click", () => {
      categoryFilters.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      currentCategory = btn.getAttribute("data-category") || "ALL";
      currentPage = 1;
      renderNews(false);
    });
  });

  function populateNewsDetailModal(item) {
    const itemTitle = pick(item, "title", "titleMy");
    const itemDetail = pick(item, "detail", "detailMy");

    const modalTitle = document.getElementById("modalNewsTitle");
    const modalImage = document.getElementById("modalNewsImage");
    const modalDate = document.getElementById("modalNewsDate");
    const modalCategory = document.getElementById("modalNewsCategory");
    const modalDetail = document.getElementById("modalNewsDetail");
    const modalLink = document.getElementById("modalNewsLink");

    if (modalTitle) modalTitle.innerText = itemTitle;
    if (modalImage) {
      const rawImgUrl = item.imageUrl || "";
      const safeRawImg = Utils.safeUrl(rawImgUrl);
      const cleanImgInput = (safeRawImg && safeRawImg !== "#") ? safeRawImg : "";
      modalImage.dataset.triedThumbnail = "";
      modalImage.onerror = () => Utils.handleImageError(modalImage, cleanImgInput);
      modalImage.src = Utils.formatDriveImageUrl(cleanImgInput) || "https://images.unsplash.com/photo-1497215728101-856f4ea42174?auto=format&fit=crop&w=1200&q=80";
      modalImage.alt = itemTitle;
    }
    if (modalDate) modalDate.innerText = Utils.formatDate(item.publishDate);
    if (modalCategory) {
      modalCategory.innerText = catLabel(item.category);
      modalCategory.className = `badge ${getCategoryBadgeClass(item.category)}`;
    }
    if (modalDetail) modalDetail.innerText = itemDetail;

    if (modalLink) {
      const safeLink = Utils.safeUrl(item.url);
      if (safeLink && safeLink !== "#") {
        modalLink.href = safeLink;
        modalLink.rel = "noopener noreferrer";
        modalLink.style.display = "inline-flex";
      } else {
        modalLink.style.display = "none";
      }
    }
  }

  window.openNewsDetail = function(id) {
    const item = newsList.find(n => String(n.id) === String(id));
    if (!item) return;
    activeDetailNewsId = item.id;
    populateNewsDetailModal(item);
    Utils.openModal("newsDetailModal");
  };

  const youtubeGrid = document.getElementById("youtubeGrid");
  const youtubeAdminActions = document.getElementById("youtubeAdminActions");
  const editVideosForm = document.getElementById("editVideosForm");

  async function loadYouTubeVideos() {
    try {
      const cached = localStorage.getItem("emp_portal_youtube_videos");
      if (cached) {
        youtubeVideos = JSON.parse(cached);
      }
    } catch (e) {

    }

    if (!youtubeVideos || youtubeVideos.length === 0) {
      youtubeVideos = CONFIG.YOUTUBE_VIDEOS || [];
    }

    renderYouTubeVideos();
    const user = Auth.getUser();
    if (user && user.isAdmin && youtubeAdminActions) {
      youtubeAdminActions.style.display = "block";
    } else if (youtubeAdminActions) {
      youtubeAdminActions.style.display = "none";
    }

    try {
      const res = await API.get("getVideos");
      if (res.success && Array.isArray(res.data) && res.data.length > 0) {
        const fresh = res.data.slice(0, 3);
        const changed = JSON.stringify(fresh) !== JSON.stringify(youtubeVideos);
        youtubeVideos = fresh;
        try { localStorage.setItem("emp_portal_youtube_videos", JSON.stringify(fresh)); } catch (e2) {}
        if (changed) renderYouTubeVideos();
      }
    } catch (e) {
    }
  }

  function renderYouTubeVideos() {
    if (!youtubeGrid) return;
    const slots = [];
    for (let i = 0; i < 3; i++) {
      slots.push(youtubeVideos[i] || (CONFIG.YOUTUBE_VIDEOS && CONFIG.YOUTUBE_VIDEOS[i]) || {
        id: `yt-${i + 1}`,
        title: tr("yt_default_title", `วิดีโอประชาสัมพันธ์ ช่องที่ ${i + 1}`, { n: i + 1 }),
        url: "https://www.youtube.com/watch?v=ScMzIvxBSi4",
        category: tr("yt_default_cat", "ประชาสัมพันธ์"),
        description: tr("yt_default_desc", "ติดตามข่าวสารและวิดีโอแนะนำการปฏิบัติงานผ่านช่องทางนี้")
      });
    }

    youtubeGrid.innerHTML = slots.map((item, idx) => {
      const embedUrl = Utils.getYouTubeEmbedUrl(item.url);
      const videoId = Utils.extractYouTubeId(item.url);
      const watchUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : (Utils.safeUrl(item.url) || "https://www.youtube.com");
      const slotNum = idx + 1;
      const vidTitle = pick(item, "title", "titleMy");
      const vidDesc = pick(item, "description", "descriptionMy") || tr("yt_default_desc", "รับชมวิดีโอสาระน่ารู้และคู่มือการทำงาน");
      const vidCat = pick(item, "category", "categoryMy") || tr("yt_default_cat", "วิดีโอ");

      return `
        <div class="youtube-card animate-slide-up" style="animation-delay: ${idx * 0.1}s;">
          <div class="youtube-player-wrapper">
            <span class="youtube-slot-badge">${Utils.escapeHtml(tr("yt_slot_badge", `ช่องที่ ${slotNum}`, { n: slotNum }))}</span>
            ${embedUrl ? `
              <iframe 
                src="${embedUrl}" 
                title="${Utils.escapeHtml(vidTitle)}" 
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" 
                allowfullscreen 
                loading="lazy">
              </iframe>
            ` : `
              <div class="youtube-placeholder">
                <p>${Utils.escapeHtml(tr("yt_no_video", "ไม่พบคลิปวิดีโอ"))}</p>
              </div>
            `}
          </div>
          <div class="youtube-card-body">
            <div class="youtube-card-meta">
              <span class="badge badge-secondary">${Utils.escapeHtml(vidCat)}</span>
              <span class="youtube-channel-label">${Utils.escapeHtml(tr("yt_channel_label", `YouTube Slot ${slotNum}`, { n: slotNum }))}</span>
            </div>
            <h3 class="youtube-card-title">${Utils.escapeHtml(vidTitle)}</h3>
            <p class="youtube-card-desc">${Utils.escapeHtml(vidDesc)}</p>
            <div class="youtube-card-footer">
              <a href="${Utils.escapeHtml(watchUrl)}" target="_blank" rel="noopener noreferrer" class="youtube-link-btn">
                <span>${Utils.escapeHtml(tr("yt_watch_btn", "เปิดดูบน YouTube"))}</span>
                ${Utils.getIcon('externalLink')}
              </a>
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  window.openEditVideosModal = function() {
    if (!Auth.isAdmin()) {
      Utils.showToast(tr("yt_admin_only", "เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถแก้ไขวิดีโอได้"), "warning");
      return;
    }

    const v1 = youtubeVideos[0] || (CONFIG.YOUTUBE_VIDEOS && CONFIG.YOUTUBE_VIDEOS[0]) || {};
    const v2 = youtubeVideos[1] || (CONFIG.YOUTUBE_VIDEOS && CONFIG.YOUTUBE_VIDEOS[1]) || {};
    const v3 = youtubeVideos[2] || (CONFIG.YOUTUBE_VIDEOS && CONFIG.YOUTUBE_VIDEOS[2]) || {};

    const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ""; };
    setEl("videoTitle1", v1.title);
    setEl("videoTitleMy1", v1.titleMy);
    setEl("videoUrl1", v1.url);
    setEl("videoDesc1", v1.description);
    setEl("videoDescMy1", v1.descriptionMy);

    setEl("videoTitle2", v2.title);
    setEl("videoTitleMy2", v2.titleMy);
    setEl("videoUrl2", v2.url);
    setEl("videoDesc2", v2.description);
    setEl("videoDescMy2", v2.descriptionMy);

    setEl("videoTitle3", v3.title);
    setEl("videoTitleMy3", v3.titleMy);
    setEl("videoUrl3", v3.url);
    setEl("videoDesc3", v3.description);
    setEl("videoDescMy3", v3.descriptionMy);

    Utils.openModal("editVideosModal");
  };

  if (editVideosForm) {
    editVideosForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!Auth.isAdmin()) {
        Utils.showToast(tr("yt_admin_only", "เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถแก้ไขวิดีโอได้"), "warning");
        return;
      }
      const saveBtn = document.getElementById("btnSaveVideos");
      const originalSaveHtml = saveBtn ? saveBtn.innerHTML : "";
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerHTML = `<span class="spinner" style="width: 18px; height: 18px; border-width: 2px;"></span> ${Utils.escapeHtml(tr("admin_saving", "กำลังบันทึกข้อมูล..."))}`;
      }

      const newVideos = [1, 2, 3].map((slot) => {
        const prev = youtubeVideos[slot - 1] || {};
        const fallbackCats = ["แนะนำองค์กร", "คู่มือการใช้งาน", "ความปลอดภัย"];
        return {
          id: `yt-${slot}`,
          title: document.getElementById(`videoTitle${slot}`)?.value.trim() || `วิดีโอช่องที่ ${slot}`,
          titleMy: document.getElementById(`videoTitleMy${slot}`)?.value.trim() || "",
          url: document.getElementById(`videoUrl${slot}`)?.value.trim() || "",
          description: document.getElementById(`videoDesc${slot}`)?.value.trim() || "",
          descriptionMy: document.getElementById(`videoDescMy${slot}`)?.value.trim() || "",
          category: prev.category || fallbackCats[slot - 1],
          categoryMy: prev.categoryMy || "",
          order: slot,
          status: "Active"
        };
      });

      const badIdx = newVideos.findIndex(v => !Utils.extractYouTubeId(v.url));
      if (badIdx !== -1) {
        Utils.showToast(tr("yt_bad_url", `ลิงก์ YouTube ช่องที่ ${badIdx + 1} ไม่ถูกต้อง`, { n: badIdx + 1 }), "warning");
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.innerHTML = originalSaveHtml;
          if (typeof I18n !== "undefined") I18n.apply(saveBtn);
        }
        return;
      }

      try {
        const user = Auth.getUser();
        const res = await API.post("updateVideos", {
          videos: newVideos,
          adminId: user ? user.employeeId : ""
        });
        if (res && res.success) {
          youtubeVideos = newVideos;
          localStorage.setItem("emp_portal_youtube_videos", JSON.stringify(newVideos));
          renderYouTubeVideos();
          Utils.showToast(res.message || "บันทึกลิงก์วิดีโอ YouTube ทั้ง 3 ช่องสำเร็จ!", "success");
          Utils.closeModal("editVideosModal");
        } else {
          Utils.showToast((res && res.message) || "บันทึกล้มเหลว: เฉพาะผู้ดูแลระบบเท่านั้น", "danger");
        }
      } catch (err) {
        Utils.showToast(tr("error_connect", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ ยังไม่ได้บันทึกข้อมูล"), "danger");
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.innerHTML = originalSaveHtml;
          if (typeof I18n !== "undefined") I18n.apply(saveBtn);
        }
      }
    });
  }

  window.addEventListener("langchange", () => {
    if (newsList.length > 0) {
      initCarousel(newsList, true);
      renderNews();
      const modal = document.getElementById("newsDetailModal");
      if (modal && modal.classList.contains("show") && activeDetailNewsId) {
        const item = newsList.find(n => String(n.id) === String(activeDetailNewsId));
        if (item) populateNewsDetailModal(item);
      }
    }
    renderYouTubeVideos();
  });
  loadNews();
  loadYouTubeVideos();
});