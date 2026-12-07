(() => {
  const SUPABASE_URL = window.SUPABASE_URL;
  const SUPABASE_KEY = window.SUPABASE_ANON_KEY;
  const BUCKET = "user-files";
  const configured = SUPABASE_URL && SUPABASE_KEY &&
    !SUPABASE_URL.includes("YOUR_") && !SUPABASE_KEY.includes("YOUR_");
  const $ = (id) => document.getElementById(id);
  let supabase = null, currentUser = null, records = [], selectedFile = null, viewMode = "grid";
  let toastTimer;

  const loginView = $("loginView"), appView = $("appView");
  const showToast = (message, error = false) => {
    const toast = $("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.className = `toast show${error ? " error" : ""}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.className = "toast"; }, 3400);
  };
  const escapeHtml = (value = "") => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
  const formatBytes = (bytes = 0) => {
    const num = Number(bytes) || 0;
    if (!num) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    const i = Math.min(Math.floor(Math.log(num) / Math.log(1024)), 3);
    return `${(num / Math.pow(1024, i)).toFixed(i ? 1 : 0)} ${units[i]}`;
  };
  const formatDate = (value) => {
    if (!value) return "";
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("vi-VN", { dateStyle: "medium", timeStyle: "short" });
  };
  const isImageType = (type) => typeof type === "string" && type.startsWith("image/");
  const fileIcon = (type) => {
    const safeType = typeof type === "string" ? type : "";
    if (safeType.startsWith("image/")) return "▧";
    if (safeType.includes("pdf")) return "PDF";
    return "FILE";
  };

  async function copyText(text) {
    const value = String(text ?? "");
    if (!value) {
      showToast("Không có nội dung văn bản để sao chép.", true);
      return false;
    }
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
        showToast("Đã sao chép nội dung.");
        return true;
      }
    } catch {
      // Fallback sang execCommand bên dưới
    }
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    try {
      const ok = document.execCommand("copy");
      if (ok) {
        showToast("Đã sao chép nội dung.");
        return true;
      }
      throw new Error("Không thể sao chép");
    } catch {
      showToast("Sao chép thất bại.", true);
      return false;
    } finally {
      document.body.removeChild(textarea);
    }
  }

  function openAddModal() {
    $("recordForm").reset();
    selectedFile = null;
    updateSelectedFile();
    $("recordModal").classList.remove("hidden");
    $("titleInput").focus();
  }
  function closeAddModal() {
    $("recordModal").classList.add("hidden");
  }
  function updateSelectedFile() {
    $("selectedFile").classList.toggle("hidden", !selectedFile);
    $("selectedFileName").textContent = selectedFile ? `${selectedFile.name} · ${formatBytes(selectedFile.size)}` : "";
  }
  function setFile(file) {
    if (!file) return;
    selectedFile = file;
    updateSelectedFile();
  }

  async function init() {
    if (!configured || !window.supabase) {
      $("configWarning").classList.remove("hidden");
      $("googleLogin").disabled = true;
      $("googleLogin").title = "Hãy cấu hình Supabase trong config.js";
      return;
    }
    supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) showToast(error.message, true);
    if (session?.user) await enterApp(session.user);
    supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) enterApp(session.user);
      else {
        currentUser = null;
        appView.classList.add("hidden");
        loginView.classList.remove("hidden");
      }
    });
  }

  async function loginGoogle() {
    if (!supabase) return;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + window.location.pathname }
    });
    if (error) showToast("Không thể đăng nhập: " + error.message, true);
  }
  async function logout() {
    const { error } = await supabase.auth.signOut();
    if (error) showToast(error.message, true);
  }

  async function enterApp(user) {
    if (!user || (currentUser && currentUser.id === user.id && !appView.classList.contains("hidden"))) return;
    currentUser = user;
    loginView.classList.add("hidden");
    appView.classList.remove("hidden");
    $("userName").textContent = user.user_metadata?.full_name || user.user_metadata?.name || "Người dùng";
    $("userEmail").textContent = user.email || "";
    $("userAvatar").src = user.user_metadata?.avatar_url || user.user_metadata?.picture || "https://placehold.co/80x80?text=U";
    await loadRecords();
  }

  async function loadRecords() {
    $("recordsContainer").innerHTML = '<div class="loading-state">Đang tải nội dung...</div>';
    try {
      const { data, error } = await supabase
        .from("records")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) {
        showToast("Không tải được dữ liệu: " + error.message, true);
        $("recordsContainer").innerHTML = "";
        return;
      }
      records = Array.isArray(data) ? data : [];
      renderRecords();
    } catch (err) {
      showToast("Lỗi khi tải dữ liệu: " + (err?.message || String(err)), true);
      $("recordsContainer").innerHTML = "";
    }
  }

  async function getFileUrl(path) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
    if (error) throw error;
    return data.signedUrl;
  }

  function renderRecords() {
    const query = $("searchInput").value.trim().toLocaleLowerCase("vi");
    const filtered = records.filter(r =>
      String(r.title || "").toLocaleLowerCase("vi").includes(query) ||
      String(r.content || "").toLocaleLowerCase("vi").includes(query) ||
      String(r.file_name || "").toLocaleLowerCase("vi").includes(query)
    );
    $("recordCount").textContent = `${filtered.length} ${filtered.length === 1 ? "mục" : "mục"}${query ? " phù hợp" : " đã lưu"}`;
    const container = $("recordsContainer");
    container.className = viewMode === "grid" ? "records-grid" : "records-list";
    $("emptyState").classList.toggle("hidden", filtered.length !== 0);
    if (!filtered.length) {
      container.innerHTML = "";
      return;
    }
    container.innerHTML = filtered.map(r => {
      const title = escapeHtml(r.title || (r.file_name ? r.file_name : "Nội dung chưa đặt tên"));
      const rawContent = String(r.content || "");
      const snippet = escapeHtml(rawContent.trim().slice(0, 130));
      const isImage = isImageType(r.file_type);
      const preview = isImage
        ? `<div class="record-preview image-preview" data-preview-id="${escapeHtml(r.id)}"><span>Đang tải ảnh...</span></div>`
        : `<div class="record-preview file-preview"><span class="file-icon">${escapeHtml(fileIcon(r.file_type))}</span><span>${r.file_name ? escapeHtml(r.file_name) : "Ghi chú văn bản"}</span></div>`;
      const copyBtn = rawContent.trim()
        ? `<button class="text-action" data-action="copy" data-id="${escapeHtml(r.id)}" type="button">Copy</button>`
        : "";
      return `<article class="record-card" data-record-id="${escapeHtml(r.id)}">
        ${preview}
        <div class="record-content">
          <div class="record-meta"><span>${r.file_path ? "TỆP ĐÍNH KÈM" : "GHI CHÚ"}</span><span>${escapeHtml(formatDate(r.created_at))}</span></div>
          <h4>${title}</h4>
          ${snippet ? `<p class="record-snippet">${snippet}</p>` : `<p class="record-snippet muted">${r.file_name ? escapeHtml(r.file_name) : "Không có nội dung văn bản"}</p>`}
          <div class="record-actions">
            <div style="display:flex;gap:10px;align-items:center;">
              <button class="text-action" data-action="view" data-id="${escapeHtml(r.id)}" type="button">Xem chi tiết ↗</button>
              ${copyBtn}
            </div>
            <button class="delete-action" data-action="delete" data-id="${escapeHtml(r.id)}" type="button">Xóa</button>
          </div>
        </div>
      </article>`;
    }).join("");

    filtered.filter(r => isImageType(r.file_type) && r.file_path).forEach(async r => {
      const el = container.querySelector(`[data-preview-id="${CSS.escape(String(r.id))}"]`);
      if (!el) return;
      try {
        const url = await getFileUrl(r.file_path);
        el.innerHTML = `<img src="${escapeHtml(url)}" alt="${escapeHtml(r.title || r.file_name || "Ảnh đã lưu")}" loading="lazy">`;
      } catch {
        el.innerHTML = '<span>Không thể tải ảnh xem trước</span>';
      }
    });
  }

  async function saveRecord(event) {
    event.preventDefault();
    const title = $("titleInput").value.trim();
    const content = $("contentInput").value.trim();
    if (!title && !content && !selectedFile) {
      showToast("Hãy nhập tiêu đề, nội dung hoặc chọn một tệp.", true);
      return;
    }
    const button = $("saveButton");
    button.disabled = true;
    button.textContent = "Đang lưu...";
    let filePath = null;
    try {
      if (selectedFile) {
        const safeName = selectedFile.name.normalize("NFKD").replace(/[^\w.-]+/g, "_").replace(/^_+/, "") || "file";
        filePath = `${currentUser.id}/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from(BUCKET).upload(filePath, selectedFile, {
          upsert: false,
          contentType: selectedFile.type || "application/octet-stream"
        });
        if (uploadError) throw uploadError;
      }
      const row = {
        user_id: currentUser.id,
        title: title || null,
        content: content || null,
        file_path: filePath,
        file_name: selectedFile?.name || null,
        file_type: selectedFile?.type || null,
        file_size: selectedFile?.size || null
      };
      const { error: insertError } = await supabase.from("records").insert(row);
      if (insertError) {
        if (filePath) await supabase.storage.from(BUCKET).remove([filePath]);
        throw insertError;
      }
      closeAddModal();
      showToast("Đã lưu nội dung thành công.");
      await loadRecords();
    } catch (error) {
      showToast("Lưu thất bại: " + (error?.message || String(error)), true);
    } finally {
      button.disabled = false;
      button.textContent = "Lưu nội dung";
    }
  }

  async function showDetail(id) {
    const record = records.find(r => String(r.id) === String(id));
    if (!record) return;
    $("detailTitle").textContent = record.title || record.file_name || "Chi tiết nội dung";
    const body = $("detailBody");
    body.innerHTML = "";
    if (record.content) {
      const section = document.createElement("div");
      section.className = "detail-text";

      const headerRow = document.createElement("div");
      headerRow.style.display = "flex";
      headerRow.style.justifyContent = "space-between";
      headerRow.style.alignItems = "center";
      headerRow.style.gap = "8px";
      headerRow.style.marginBottom = "6px";

      const label = document.createElement("p");
      label.className = "eyebrow";
      label.style.margin = "0";
      label.textContent = "NỘI DUNG VĂN BẢN";

      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.className = "text-action";
      copyButton.textContent = "Sao chép nội dung";
      copyButton.addEventListener("click", () => copyText(record.content));

      headerRow.append(label, copyButton);

      const text = document.createElement("p");
      text.className = "detail-copy";
      text.style.margin = "0";
      text.textContent = record.content;

      section.append(headerRow, text);
      body.append(section);
    }
    if (record.file_path) {
      try {
        const url = await getFileUrl(record.file_path);
        const fileSection = document.createElement("div");
        fileSection.className = "detail-file";
        if (isImageType(record.file_type)) {
          const img = document.createElement("img");
          img.src = url;
          img.alt = record.file_name || "Ảnh";
          img.className = "detail-image";
          fileSection.append(img);
        }
        const info = document.createElement("p");
        info.textContent = `${record.file_name || "Tệp đính kèm"} · ${formatBytes(record.file_size)}`;
        const link = document.createElement("a");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener";
        link.className = "primary-button download-link";
        link.textContent = "Mở / tải tệp ↓";
        fileSection.append(info, link);
        body.append(fileSection);
      } catch (error) {
        showToast("Không mở được tệp: " + (error?.message || String(error)), true);
      }
    }
    if (!record.content && !record.file_path) {
      const p = document.createElement("p");
      p.textContent = "Bản ghi này chưa có nội dung.";
      body.append(p);
    }
    $("detailModal").classList.remove("hidden");
  }

  async function deleteRecord(id) {
    const record = records.find(r => String(r.id) === String(id));
    if (!record) return;
    if (!window.confirm(`Bạn có chắc muốn xóa "${record.title || record.file_name || "nội dung này"}"?`)) return;
    try {
      if (record.file_path) {
        const { error } = await supabase.storage.from(BUCKET).remove([record.file_path]);
        if (error) throw error;
      }
      const { error } = await supabase.from("records").delete().eq("id", id);
      if (error) throw error;
      showToast("Đã xóa nội dung.");
      await loadRecords();
    } catch (error) {
      showToast("Xóa thất bại: " + (error?.message || String(error)), true);
    }
  }

  $("googleLogin").addEventListener("click", loginGoogle);
  $("logoutButton").addEventListener("click", logout);
  ["topAddButton", "emptyAddButton"].forEach(id => $(id).addEventListener("click", openAddModal));
  $("closeModal").addEventListener("click", closeAddModal);
  $("cancelModal").addEventListener("click", closeAddModal);
  $("recordModal").addEventListener("click", e => { if (e.target.dataset.close) closeAddModal(); });
  $("recordForm").addEventListener("submit", saveRecord);
  $("fileInput").addEventListener("change", e => setFile(e.target.files[0]));
  $("removeFile").addEventListener("click", () => {
    selectedFile = null;
    $("fileInput").value = "";
    updateSelectedFile();
  });
  const dropZone = $("dropZone");
  ["dragenter", "dragover"].forEach(type => dropZone.addEventListener(type, e => {
    e.preventDefault();
    dropZone.classList.add("drag-over");
  }));
  ["dragleave", "drop"].forEach(type => dropZone.addEventListener(type, e => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
  }));
  dropZone.addEventListener("drop", e => setFile(e.dataTransfer.files[0]));
  $("searchInput").addEventListener("input", renderRecords);
  $("gridView").addEventListener("click", () => {
    viewMode = "grid";
    $("gridView").classList.add("selected");
    $("listView").classList.remove("selected");
    renderRecords();
  });
  $("listView").addEventListener("click", () => {
    viewMode = "list";
    $("listView").classList.add("selected");
    $("gridView").classList.remove("selected");
    renderRecords();
  });
  $("recordsContainer").addEventListener("click", e => {
    const button = e.target.closest("[data-action]");
    if (!button) return;
    const id = button.dataset.id;
    if (button.dataset.action === "view") showDetail(id);
    if (button.dataset.action === "copy") {
      const record = records.find(r => String(r.id) === String(id));
      copyText(record?.content || "");
    }
    if (button.dataset.action === "delete") deleteRecord(id);
  });
  $("closeDetail").addEventListener("click", () => $("detailModal").classList.add("hidden"));
  $("detailModal").addEventListener("click", e => { if (e.target.dataset.detailClose) $("detailModal").classList.add("hidden"); });
  init();
})();
```[cite: 11]

Bạn lưu file `app.js`, đẩy lên GitHub và nhấn **Ctrl + Shift + R** trên trình duyệt để cập nhật bản mới[cite: 5, 11].
