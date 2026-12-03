// The volume keys scroll what you are reading: -1 is up (older), 1 is down. A terminal is told with a wheel event.
(function (direction) {
  var terminal = document.querySelector('.term-host .xterm-screen');
  if (terminal) {
    var box = terminal.getBoundingClientRect();
    terminal.dispatchEvent(new WheelEvent('wheel', { deltaY: direction * 120, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, bubbles: true, cancelable: true }));
    return 'terminal';
  }
  var reading = document.querySelector('.chat-pane [data-slot=message-scroller-viewport]') || document.querySelector('.split-files .overflow-auto');
  if (!reading) return '';
  reading.scrollBy({ top: direction * reading.clientHeight * 0.7 });
  return reading.closest('.chat-pane') ? 'chat' : 'files';
})
