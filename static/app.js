const dropZone = document.getElementById("dropZone");
const fileInput = document.getElementById("fileInput");
const uploadSection = document.getElementById("uploadSection");
const menuToggle = document.getElementById("menuToggle");
const quickUploadBtn = document.getElementById("quickUploadBtn");
const stagingArea = document.getElementById("stagingArea");
const previewGrid = document.getElementById("previewGrid");
const titleInput = document.getElementById("titleInput");
const tagInput = document.getElementById("tagInput");
const clearBtn = document.getElementById("clearBtn");
const uploadBtn = document.getElementById("uploadBtn");
const progressWrap = document.getElementById("progressWrap");
const progressBar = document.getElementById("progressBar");

const searchInput = document.getElementById("searchInput");
const totalBadge = document.getElementById("totalBadge");
const tagFilters = document.getElementById("tagFilters");
const galleryGrid = document.getElementById("galleryGrid");
const emptyState = document.getElementById("emptyState");

const lightbox = document.getElementById("lightbox");
const lbImg = document.getElementById("lbImg");
const lbTitle = document.getElementById("lbTitle");
const lbInfo = document.getElementById("lbInfo");
const lbCopy = document.getElementById("lbCopy");
const lbDownload = document.getElementById("lbDownload");
const lbDelete = document.getElementById("lbDelete");
const lbClose = document.getElementById("lbClose");
const lbPrev = document.getElementById("lbPrev");
const lbNext = document.getElementById("lbNext");
const toastEl = document.getElementById("toast");

let stagedFiles = [];
let allImages = [];
let filteredImages = [];
let activeTag = "";
let currentLbIndex = -1;
let toastTimer = null;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 3000);
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

// Staging & Upload
function addFiles(files) {
  const valid = Array.from(files).filter((f) => f.type.startsWith("image/"));
  if (!valid.length) {
    showToast("Vui lòng chọn file ảnh hợp lệ.");
    return;
  }
  stagedFiles = [...stagedFiles, ...valid];
  renderStaging();
}

function renderStaging() {
  previewGrid.innerHTML = "";
  if (!stagedFiles.length) {
    stagingArea.classList.add("hidden");
    return;
  }
  stagingArea.classList.remove("hidden");
  titleInput.disabled = stagedFiles.length > 1;
  if (stagedFiles.length > 1) {
    titleInput.value = "";
    titleInput.placeholder = "Đang chọn nhiều ảnh (tự động dùng tên file)";
  } else {
    titleInput.placeholder = "Tiêu đề ảnh (tùy chọn)";
  }

  stagedFiles.forEach((file, idx) => {
    const item = document.createElement("div");
    item.className = "preview-item";
    const img = document.createElement("img");
    img.src = URL.createObjectURL(file);
    img.onload = () => URL.revokeObjectURL(img.src);

    const rm = document.createElement("button");
    rm.className = "preview-remove";
    rm.type = "button";
    rm.textContent = "×";
    rm.onclick = () => {
      stagedFiles.splice(idx, 1);
      renderStaging();
    };

    item.appendChild(img);
    item.appendChild(rm);
    previewGrid.appendChild(item);
  });
}

dropZone.addEventListener("click", () => fileInput.click());
if (menuToggle) {
  menuToggle.addEventListener("click", () => {
    uploadSection.classList.toggle("hidden");
  });
}
if (quickUploadBtn) {
  quickUploadBtn.addEventListener("click", () => {
    uploadSection.classList.remove("hidden");
    uploadSection.scrollIntoView({ behavior: "smooth" });
    fileInput.click();
  });
}
dropZone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    fileInput.click();
  }
});

fileInput.addEventListener("change", (e) => {
  addFiles(e.target.files);
  fileInput.value = "";
});

dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("dragover");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("dragover");
});

dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropZone.classList.remove("dragover");
  addFiles(e.dataTransfer.files);
});

clearBtn.addEventListener("click", () => {
  stagedFiles = [];
  titleInput.value = "";
  tagInput.value = "";
  renderStaging();
});

uploadBtn.addEventListener("click", () => {
  if (!stagedFiles.length) return;

  const form = new FormData();
  stagedFiles.forEach((f) => form.append("files", f));
  if (titleInput.value.trim()) form.append("title", titleInput.value.trim());
  if (tagInput.value.trim()) form.append("tag", tagInput.value.trim());

  uploadBtn.disabled = true;
  progressWrap.classList.remove("hidden");
  progressBar.style.width = "0%";

  const xhr = new XMLHttpRequest();
  xhr.open("POST", "/api/upload");

  xhr.upload.onprogress = (e) => {
    if (e.lengthComputable) {
      progressBar.style.width = `${Math.round((e.loaded / e.total) * 100)}%`;
    }
  };

  xhr.onload = () => {
    uploadBtn.disabled = false;
    progressWrap.classList.add("hidden");
    try {
      const res = JSON.parse(xhr.responseText);
      if (xhr.status >= 200 && xhr.status < 300) {
        showToast(`Đã tải lên ${res.count} ảnh thành công!`);
        stagedFiles = [];
        titleInput.value = "";
        tagInput.value = "";
        renderStaging();
        loadImages();
      } else {
        showToast(res.error || "Tải lên thất bại.");
      }
    } catch {
      showToast("Lỗi phản hồi từ máy chủ.");
    }
  };

  xhr.onerror = () => {
    uploadBtn.disabled = false;
    progressWrap.classList.add("hidden");
    showToast("Không thể kết nối tới máy chủ.");
  };

  xhr.send(form);
});

// Gallery
async function loadImages() {
  const q = encodeURIComponent(searchInput.value.trim());
  const res = await fetch(`/api/images?q=${q}`);
  const data = await res.json();
  allImages = data.images || [];
  renderTags();
  applyFilter();
}

function renderTags() {
  const tags = Array.from(new Set(allImages.map((i) => i.tag).filter(Boolean)));
  tagFilters.innerHTML = "";

  const allBtn = document.createElement("button");
  allBtn.className = `tag-pill ${activeTag === "" ? "active" : ""}`;
  allBtn.textContent = "Tất cả";
  allBtn.onclick = () => {
    activeTag = "";
    renderTags();
    applyFilter();
  };
  tagFilters.appendChild(allBtn);

  tags.forEach((tag) => {
    const btn = document.createElement("button");
    btn.className = `tag-pill ${activeTag === tag ? "active" : ""}`;
    btn.textContent = `#${tag}`;
    btn.onclick = () => {
      activeTag = tag;
      renderTags();
      applyFilter();
    };
    tagFilters.appendChild(btn);
  });
}

function applyFilter() {
  filteredImages = activeTag
    ? allImages.filter((i) => i.tag === activeTag)
    : allImages;

  totalBadge.textContent = `${filteredImages.length} ảnh`;
  galleryGrid.innerHTML = "";

  if (!filteredImages.length) {
    emptyState.classList.remove("hidden");
    return;
  }
  emptyState.classList.add("hidden");

  filteredImages.forEach((img, idx) => {
    const card = document.createElement("article");
    card.className = "card";

    const thumb = document.createElement("div");
    thumb.className = "card-thumb";
    thumb.onclick = () => openLightbox(idx);
    const el = document.createElement("img");
    el.src = img.url;
    el.alt = img.title;
    el.loading = "lazy";
    thumb.appendChild(el);

    const badge = document.createElement("span");
    badge.className = "thumb-badge";
    badge.innerHTML = `<span class="hd-tag">HD</span>${formatBytes(img.size_bytes)}`;
    thumb.appendChild(badge);

    const body = document.createElement("div");
    body.className = "card-body";

    const title = document.createElement("div");
    title.className = "card-title";
    title.textContent = img.title;
    title.title = img.title;
    title.onclick = () => openLightbox(idx);

    const channel = document.createElement("div");
    channel.className = "card-channel";
    const check = document.createElement("span");
    check.className = "verified-dot";
    check.textContent = "✓";
    const chName = document.createElement("span");
    chName.textContent = img.tag ? `#${img.tag}` : "TianChuong";
    channel.appendChild(check);
    channel.appendChild(chName);

    const meta = document.createElement("div");
    meta.className = "card-meta";
    const dateSpan = document.createElement("span");
    dateSpan.textContent = formatDate(img.created_at);
    meta.appendChild(dateSpan);

    const actions = document.createElement("div");
    actions.className = "card-actions";

    const copyBtn = document.createElement("button");
    copyBtn.textContent = "Copy link";
    copyBtn.onclick = () => copyLink(img.url);

    const delBtn = document.createElement("button");
    delBtn.className = "del-btn";
    delBtn.textContent = "Xóa";
    delBtn.onclick = () => deleteImage(img.id);

    actions.appendChild(copyBtn);
    actions.appendChild(delBtn);

    body.appendChild(title);
    body.appendChild(channel);
    body.appendChild(meta);
    body.appendChild(actions);

    card.appendChild(thumb);
    card.appendChild(body);
    galleryGrid.appendChild(card);
  });
}

async function copyLink(relUrl) {
  const full = `${window.location.origin}${relUrl}`;
  try {
    await navigator.clipboard.writeText(full);
    showToast("Đã sao chép đường dẫn ảnh!");
  } catch {
    showToast(full);
  }
}

async function deleteImage(id) {
  if (!confirm("Bạn có chắc muốn xóa ảnh này không?")) return;
  const res = await fetch(`/api/images/${id}`, { method: "DELETE" });
  if (res.ok) {
    showToast("Đã xóa ảnh.");
    closeLightbox();
    loadImages();
  } else {
    showToast("Không thể xóa ảnh.");
  }
}

// Lightbox
function openLightbox(idx) {
  currentLbIndex = idx;
  const img = filteredImages[idx];
  if (!img) return;
  lbImg.src = img.url;
  lbImg.alt = img.title;
  lbTitle.textContent = img.title;
  lbInfo.textContent = `${img.original_name} • ${formatBytes(img.size_bytes)} • ${formatDate(img.created_at)}`;
  lbDownload.href = img.url;
  lbDownload.download = img.original_name;
  lbCopy.onclick = () => copyLink(img.url);
  lbDelete.onclick = () => deleteImage(img.id);
  lightbox.classList.remove("hidden");
}

function closeLightbox() {
  lightbox.classList.add("hidden");
  currentLbIndex = -1;
}

lbClose.addEventListener("click", closeLightbox);
lightbox.addEventListener("click", (e) => {
  if (e.target === lightbox) closeLightbox();
});
lbPrev.addEventListener("click", () => {
  if (!filteredImages.length) return;
  openLightbox((currentLbIndex - 1 + filteredImages.length) % filteredImages.length);
});
lbNext.addEventListener("click", () => {
  if (!filteredImages.length) return;
  openLightbox((currentLbIndex + 1) % filteredImages.length);
});

document.addEventListener("keydown", (e) => {
  if (lightbox.classList.contains("hidden")) return;
  if (e.key === "Escape") closeLightbox();
  if (e.key === "ArrowLeft") lbPrev.click();
  if (e.key === "ArrowRight") lbNext.click();
});

let searchTimer = null;
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadImages, 200);
});

loadImages();
