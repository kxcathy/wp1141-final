/**
 * AutoAnimate - 簡化版本
 * 為 DOM 元素的新增、移除和重新排序添加動畫效果
 */

function autoAnimate(element, options = {}) {
  if (!element || !(element instanceof Element)) {
    return () => {}; // 返回清理函數
  }

  const {
    duration = 200,
    easing = 'ease-out'
  } = options;

  // 使用 MutationObserver 監聽 DOM 變化
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.type === 'childList') {
        // 處理新增的節點
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            // 添加進入動畫
            node.style.opacity = '0';
            node.style.transform = 'translateY(-10px)';
            requestAnimationFrame(() => {
              node.style.transition = `opacity ${duration}ms ${easing}, transform ${duration}ms ${easing}`;
              node.style.opacity = '1';
              node.style.transform = 'translateY(0)';
            });
          }
        });

        // 處理移除的節點
        mutation.removedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            // 添加離開動畫
            node.style.transition = `opacity ${duration}ms ${easing}, transform ${duration}ms ${easing}`;
            node.style.opacity = '0';
            node.style.transform = 'translateY(-10px)';
          }
        });
      }
    });
  });

  // 開始觀察
  observer.observe(element, {
    childList: true,
    subtree: false
  });

  // 返回清理函數
  return () => {
    observer.disconnect();
  };
}

// 導出（支援 ES module 和全局變數）
if (typeof module !== 'undefined' && module.exports) {
  module.exports = autoAnimate;
}
if (typeof window !== 'undefined') {
  window.autoAnimate = autoAnimate;
}
