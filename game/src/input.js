// Keyboard and mouse state for desktop play. The game reads this, never the
// DOM events directly, so the screenshot autopilot can drive the same actions.
export function createInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, down: false, pressed: false, pressX: 0, pressY: 0 };

  function toCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return { x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY };
  }

  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) event.preventDefault();
    if (!event.repeat) keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('mousemove', (event) => {
    const p = toCanvas(event);
    mouse.x = p.x;
    mouse.y = p.y;
  });
  canvas.addEventListener('mousedown', (event) => {
    const p = toCanvas(event);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.down = true;
    mouse.pressed = true;
    mouse.pressX = p.x;
    mouse.pressY = p.y;
  });
  window.addEventListener('mouseup', () => {
    mouse.down = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    keys,
    mouse,
    down(code) {
      return keys.has(code);
    },
    // True once for each physical press of the named key.
    consume(code) {
      if (keys.has(code)) {
        keys.delete(code);
        return true;
      }
      return false;
    },
    consumeClick() {
      if (mouse.pressed) {
        mouse.pressed = false;
        return { x: mouse.pressX, y: mouse.pressY };
      }
      return null;
    },
  };
}
