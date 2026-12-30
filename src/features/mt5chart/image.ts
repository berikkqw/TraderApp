/** Lets the user pick a picture and shrinks it so the drawings file stays small. */
export function readImage(): Promise<{ src: string; ratio: number } | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp';
    input.addEventListener('cancel', () => resolve(null));
    input.onchange = () => {
      const file = input.files?.[0]; if (!file) { resolve(null); return; }
      const reader = new FileReader(); reader.onerror = () => reject(new Error('IMAGE'));
      reader.onload = () => {
        const img = new Image(); img.onerror = () => reject(new Error('IMAGE'));
        img.onload = () => {
          const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight)), canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.naturalWidth * k)); canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
          canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
          const src = canvas.toDataURL('image/webp', 0.85);
          if (src.length > 2_900_000) reject(new Error('IMAGE')); else resolve({ src, ratio: canvas.height / canvas.width });
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    };
    input.click();
  });
}
