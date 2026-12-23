(function () {
  const fileInput = document.getElementById("wallart-output-image");
  const widthInput = document.getElementById("wallart-output-width");
  const heightInput = document.getElementById("wallart-output-height");
  const modeSelect = document.getElementById("wallart-output-mode");
  const generateBtn = document.getElementById("wallart-output-generate");
  const downloadBtn = document.getElementById("wallart-output-download");
  const useBtn = document.getElementById("wallart-output-use");
  const previewImg = document.getElementById("wallart-output-preview");
  const statusEl = document.getElementById("wallart-output-status");

  let previewUrl = null;
  let generatedBlob = null;
  let generatedFileName = "converted-image.png";

  modeSelect.value = "maximize";

  function revokePreviousPreview() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }
  }

  function readImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("画像を読み込めませんでした"));
      img.src = URL.createObjectURL(file);
    });
  }

  function createOutputCanvas(img, mode, targetWidth, targetHeight) {
    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, targetWidth, targetHeight);

    if (mode === "stretch") {
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      return canvas;
    }

    let scale;
    if (mode === "maximize") {
      const widthScale = targetWidth / img.width;
      const heightScale = targetHeight / img.height;
      scale = Math.max(widthScale, heightScale);
    } else if (mode === "vertical") {
      scale = Math.min(targetHeight / img.height, targetWidth / img.width);
    } else {
      scale = Math.min(targetWidth / img.width, targetHeight / img.height);
    }
    const drawWidth = img.width * scale;
    const drawHeight = img.height * scale;
    const offsetX = (targetWidth - drawWidth) / 2;
    const offsetY = (targetHeight - drawHeight) / 2;

    ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);
    return canvas;
  }

  function canvasToPngBlob(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("PNGの生成に失敗しました"));
        }
      }, "image/png");
    });
  }

  function showActionButtons() {
    downloadBtn.classList.remove("is-hidden");
    useBtn.classList.remove("is-hidden");
  }

  function hideActionButtons() {
    downloadBtn.classList.add("is-hidden");
    useBtn.classList.add("is-hidden");
  }

  async function generateOutput() {
    const file = fileInput.files[0];
    if (!file) {
      statusEl.textContent = "画像を選択してください。";
      hideActionButtons();
      return null;
    }

    const targetWidth = Math.max(1, parseInt(widthInput.value, 10) || 840);
    const targetHeight = Math.max(1, parseInt(heightInput.value, 10) || 513);

    generateBtn.disabled = true;
    hideActionButtons();
    statusEl.textContent = "生成中...";

    try {
      const img = await readImage(file);
      const canvas = createOutputCanvas(img, modeSelect.value, targetWidth, targetHeight);
      const blob = await canvasToPngBlob(canvas);
      const outputUrl = URL.createObjectURL(blob);
      revokePreviousPreview();
      previewUrl = outputUrl;
      previewImg.src = outputUrl;
      previewImg.style.display = "block";

      generatedBlob = blob;
      generatedFileName = `${file.name.replace(/\.[^.]+$/, "")}-${targetWidth}x${targetHeight}-${modeSelect.value}.png`;
      statusEl.textContent = `${generatedFileName} を生成しました。`;
      showActionButtons();
      return blob;
    } catch (error) {
      statusEl.textContent = error.message;
      return null;
    } finally {
      generateBtn.disabled = false;
    }
  }

  generateBtn.addEventListener("click", async () => {
    await generateOutput();
  });

  downloadBtn.addEventListener("click", async () => {
    if (!generatedBlob) {
      const blob = await generateOutput();
      if (!blob) {
        return;
      }
    }

    const link = document.createElement("a");
    link.href = URL.createObjectURL(generatedBlob);
    link.download = generatedFileName;
    link.click();
    statusEl.textContent = `${generatedFileName} をダウンロードしました。`;
  });

  useBtn.addEventListener("click", async () => {
    if (!generatedBlob) {
      const blob = await generateOutput();
      if (!blob) {
        return;
      }
    }

    const file = new File([generatedBlob], generatedFileName, { type: "image/png" });
    const reader = new FileReader();
    reader.onload = () => {
      sessionStorage.setItem("pendingWallartImage", reader.result);
      sessionStorage.setItem("pendingWallartImageName", generatedFileName);
      window.location.href = "wallart.html";
    };
    reader.readAsDataURL(file);
  });
})();
