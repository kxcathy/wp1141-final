// 動態載入字體文件
(function() {
  'use strict';
  
  // 定義字體
  const fonts = [
    {
      family: 'Inter',
      weight: 400,
      file: 'fonts/Inter-Regular.ttf'
    },
    {
      family: 'Inter',
      weight: 500,
      file: 'fonts/Inter-Medium.ttf'
    },
    {
      family: 'Inter',
      weight: 600,
      file: 'fonts/Inter-SemiBold.ttf'
    },
    {
      family: 'WenQuanYi Micro Hei',
      weight: 400,
      file: 'fonts/wqy-microhei-Regular.ttf'
    },
    {
      family: 'WenQuanYi Micro Hei',
      weight: 500,
      file: 'fonts/wqy-microhei-Regular.ttf' // 使用 Regular 作為 Medium
    },
    {
      family: 'WenQuanYi Micro Hei',
      weight: 700,
      file: 'fonts/wqy-microhei-Bold.ttf'
    }
  ];
  
  // 載入所有字體
  const loadFonts = async () => {
    const fontPromises = fonts.map(font => {
      // 為中文字體添加 unicode-range
      const options = {
        weight: font.weight,
        style: 'normal',
        display: 'swap'
      };
      
      // 如果是中文字體，添加 unicode-range
      if (font.family === 'WenQuanYi Micro Hei' || font.family === 'Noto Sans TC') {
        options.unicodeRange = 'U+4E00-9FFF, U+3400-4DBF, U+20000-2A6DF, U+2A700-2B73F, U+2B740-2B81F, U+2B820-2CEAF, U+F900-FAFF, U+2F800-2FA1F';
      }
      
      // 根據字體格式選擇正確的 format
      const format = font.format || 'truetype';
      const fontFace = new FontFace(
        font.family,
        `url(${chrome.runtime.getURL(font.file)}) format('${format}')`,
        options
      );
      
      return fontFace.load()
        .then(loadedFont => {
          document.fonts.add(loadedFont);
          console.log(`✅ 字體載入成功: ${font.family} (${font.weight})`);
          return loadedFont;
        })
        .catch(error => {
          console.error(`❌ 字體載入失敗: ${font.family} (${font.weight})`, error);
          throw error;
        });
    });
    
    try {
      // 等待所有字體載入完成
      await Promise.all(fontPromises);
      
      // 等待 document.fonts.ready 確保字體已準備好
      await document.fonts.ready;
      
      console.log('🎉 所有字體已載入並準備就緒');
      
      // 列出所有已載入的字體來調試
      console.log('📋 已載入的字體列表:');
      for (const font of document.fonts) {
        console.log(`  - ${font.family} (weight: ${font.weight}, style: ${font.style}, status: ${font.status})`);
      }
      
      // 檢查字體是否真的可用（使用多種方式）
      const interAvailable1 = document.fonts.check('16px Inter');
      const interAvailable2 = document.fonts.check('16px "Inter"');
      const wqyAvailable1 = document.fonts.check('16px "WenQuanYi Micro Hei"');
      const wqyAvailable2 = document.fonts.check('16px WenQuanYi Micro Hei');
      
      console.log('字體可用性檢查:');
      console.log(`  Inter (單引號): ${interAvailable1 ? '✅' : '❌'}`);
      console.log(`  Inter (雙引號): ${interAvailable2 ? '✅' : '❌'}`);
      console.log(`  WenQuanYi Micro Hei (雙引號): ${wqyAvailable1 ? '✅' : '❌'}`);
      console.log(`  WenQuanYi Micro Hei (無引號): ${wqyAvailable2 ? '✅' : '❌'}`);
      
      // 無論 check 結果如何，都強制應用字體
      // 因為字體已經載入，只是瀏覽器可能還沒完全準備好
      const root = document.documentElement;
      const body = document.body;
      
      // 強制更新根元素和 body 的 font-family
      // 中文字體優先順序：文泉驛微米黑（已載入，最簡約輕量）> 苹方（Mac）> 微軟雅黑（Win）> 微軟正黑體（保底）
      const fontStack = "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'WenQuanYi Micro Hei', 'PingFang TC', 'Microsoft YaHei', 'Microsoft JhengHei', sans-serif";
      // 將文泉驛微米黑放在最前面，強制中文使用它
      const chineseFontStack = "'WenQuanYi Micro Hei', " + fontStack;
      
      root.style.setProperty('font-family', chineseFontStack, 'important');
      if (body) {
        body.style.setProperty('font-family', chineseFontStack, 'important');
      }
      
      // 強制所有元素使用新字體
      // 特別為中文字符創建專門的樣式，將 Noto Sans TC 放在最前面
      const style = document.createElement('style');
      style.id = 'force-fonts-style';
      style.textContent = `
        /* 為所有元素設置字體，中文字體優先 */
        * {
          font-family: ${chineseFontStack} !important;
        }
        /* 特別為中文語言標籤的元素設置 */
        html:lang(zh), html:lang(zh-TW), html:lang(zh-Hant),
        body:lang(zh), body:lang(zh-TW), body:lang(zh-Hant),
        [lang="zh"], [lang="zh-TW"], [lang="zh-Hant"] {
          font-family: 'WenQuanYi Micro Hei', ${fontStack} !important;
        }
      `;
      
      // 移除舊的樣式（如果存在）
      const oldStyle = document.getElementById('force-fonts-style');
      if (oldStyle) {
        oldStyle.remove();
      }
      
      document.head.appendChild(style);
      
      // 觸發 reflow 來強制重新渲染
      void root.offsetHeight;
      if (body) {
        void body.offsetHeight;
      }
      
      console.log('🔄 已強制應用字體到所有元素');
      
      // 等待一小段時間後再次檢查並強制應用中文字體
      setTimeout(() => {
        const finalInterCheck = document.fonts.check('16px Inter');
        const finalWqyCheck = document.fonts.check('16px "WenQuanYi Micro Hei"');
        console.log('⏱️ 延遲檢查（500ms後）:');
        console.log(`  Inter: ${finalInterCheck ? '✅' : '❌'}`);
        console.log(`  WenQuanYi Micro Hei: ${finalWqyCheck ? '✅' : '❌'}`);
        
        // 檢查實際渲染的字體
        if (body) {
          const computedFont = getComputedStyle(body).fontFamily;
          console.log(`📝 實際應用的字體: ${computedFont}`);
          
          // 如果文泉驛微米黑可用，再次強制應用（確保中文使用它）
          if (finalWqyCheck) {
            // 創建一個測試元素來檢查中文字體渲染
            const testEl = document.createElement('span');
            testEl.textContent = '測試';
            testEl.style.fontFamily = 'WenQuanYi Micro Hei';
            testEl.style.position = 'absolute';
            testEl.style.visibility = 'hidden';
            document.body.appendChild(testEl);
            
            const testFont = getComputedStyle(testEl).fontFamily;
            console.log(`🔍 中文測試元素字體: ${testFont}`);
            
            if (testFont.includes('WenQuanYi Micro Hei') || testFont.includes('Micro Hei')) {
              console.log('✅ 中文字體已正確應用');
            } else {
              console.log('⚠️ 中文字體可能需要額外處理');
              // 再次強制應用
              root.style.setProperty('font-family', chineseFontStack, 'important');
            }
            
            document.body.removeChild(testEl);
          }
        }
      }, 500);
    } catch (error) {
      console.error('字體載入過程中發生錯誤:', error);
    }
  };
  
  // 立即開始載入字體
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadFonts);
  } else {
    loadFonts();
  }
})();

