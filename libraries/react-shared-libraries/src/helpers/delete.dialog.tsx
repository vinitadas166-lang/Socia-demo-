'use client';

export const deleteDialog = (
  message: string,
  confirmButton = 'Yes, delete it!',
  title = 'Are you sure?',
  cancelButton = 'Cancel',
  _extra?: any
): Promise<boolean> => {
  if (typeof document === 'undefined') {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,0.65);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';

    const box = document.createElement('div');
    box.style.cssText =
      'background:#1a1919;color:#ffffff;border:1px solid #2b2b2b;border-radius:14px;max-width:420px;width:100%;padding:24px;box-shadow:0 16px 40px rgba(0,0,0,0.6);font-family:inherit;';

    const h = document.createElement('div');
    h.style.cssText = 'font-size:18px;font-weight:600;margin-bottom:10px;';
    h.textContent = title;

    const p = document.createElement('div');
    p.style.cssText = 'font-size:14px;color:#b8b8b8;margin-bottom:22px;line-height:1.5;';
    p.textContent = message;

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;justify-content:flex-end;gap:10px;';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = cancelButton;
    cancelBtn.style.cssText =
      'padding:8px 16px;border-radius:8px;border:1px solid #3a3939;background:#2a2929;color:#fff;font-size:14px;cursor:pointer;';

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.textContent = confirmButton;
    confirmBtn.style.cssText =
      'padding:8px 16px;border-radius:8px;border:none;background:#612bd3;color:#fff;font-size:14px;font-weight:500;cursor:pointer;';

    const cleanup = (result: boolean) => {
      overlay.remove();
      resolve(result);
    };

    cancelBtn.onclick = () => cleanup(false);
    confirmBtn.onclick = () => cleanup(true);
    overlay.onclick = (e) => {
      if (e.target === overlay) cleanup(false);
    };

    actions.append(cancelBtn, confirmBtn);
    box.append(h, p, actions);
    overlay.append(box);
    document.body.append(overlay);
  });
};
