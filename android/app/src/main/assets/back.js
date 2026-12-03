// The back button first closes whatever is open (dialog, sheet, menu); false means nothing was.
(function () {
  if (!document.querySelector('[role=dialog], [role=alertdialog], [role=menu], [role=listbox]')) return false;
  (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  return true;
})()
