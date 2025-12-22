'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface InstructionContent {
  subtitle?: string;
  paragraphs: string[];
  lists?: {
    title: string;
    items: string[];
  }[];
}

interface InstructionItem {
  id: number;
  title: string;
  content: InstructionContent;
  mediaType: 'image' | 'video';
  mediaPath: string;
}

// 解析 instruction.md 的內容
const instructions: InstructionItem[] = [
  {
    id: 1,
    title: '01. Popup（快速入口）',
    content: {
      subtitle: '快速存取與管理入口',
      paragraphs: [
        '在瀏覽器工具列點擊 Extension 圖示，即可開啟 Popup。',
        '點擊「前往完整頁面」，進入完整的清單管理頁面。',
        'Popup 內也提供常用的快速操作，讓你隨時管理分頁。',
      ],
    },
    mediaType: 'image',
    mediaPath: '/instruction/1.png',
  },
  {
    id: 2,
    title: '02. 建立新清單',
    content: {
      subtitle: '將目前分頁一次收藏',
      paragraphs: [
        '一鍵收藏目前視窗中的所有分頁，並儲存為一個清單。',
        '清單會保留群組名稱與顏色，以及原本的分頁順序。',
        '所有資料會儲存在瀏覽器的 local storage 中。',
        '若目前視窗是由現有清單（父清單）開啟，系統會詢問是否要覆蓋該清單。',
        '選擇覆蓋後，父清單的內容將被新的清單取代，不會額外創建新的清單。'
      ],
    },
    mediaType: 'image',
    mediaPath: '/instruction/2.png',
  },
  {
    id: 3,
    title: '03. 左側欄目錄',
    content: {
      subtitle: '清單與群組一覽',
      paragraphs: [
        '左側欄會顯示目前所有清單與其群組結構。',
        '點擊任一清單或群組，即可快速定位並聚焦該內容。',
        '方便在大量清單中快速切換與管理。',
      ],
    },
    mediaType: 'image',
    mediaPath: '/instruction/3.png',
  },
  {
    id: 4,
    title: '04. 手動新增分頁／群組',
    content: {
      subtitle: '彈性補齊內容',
      paragraphs: [
        '新增分頁時，可選擇「手動輸入網址」或「從書籤中選擇」。',
        '新增群組時，可自訂群組名稱與顏色，方便視覺區分。',
        '適合用來補齊或調整既有清單內容。',
      ],
    },
    mediaType: 'image',
    mediaPath: '/instruction/4.png',
  },
  {
    id: 5,
    title: '05. 開啟清單／群組',
    content: {
      subtitle: '一鍵還原工作情境',
      paragraphs: [
        '可一鍵開啟整個清單或單一群組。',
        '提供「在目前視窗開啟」與「在新視窗開啟」兩種方式。',
        '開啟後會完整保留群組名稱、顏色與分頁順序。',
      ],
    },
    mediaType: 'image',
    mediaPath: '/instruction/5.png',
  },
  {
    id: 6,
    title: '06. 分享清單',
    content: {
      subtitle: '快速建立可分享連結',
      paragraphs: [
        '點擊清單底部的「分享清單」，設定有效期限與自訂 ID，即可完成分享。',
        '點選「顯示分享資訊」，即可查看分享連結、ID 及發布／到期時間。',
        '分享後仍可更新清單內容或修改自訂 ID。',
      ],
    },
    mediaType: 'image',
    mediaPath: '/instruction/6.png',
  },
  {
    id: 7,
    title: '07. 拖曳排序',
    content: {
      subtitle: '直覺調整順序',
      paragraphs: [
        '透過拖曳即可重新排序同一群組內的群組或分頁。',
        '不需要額外設定，就能快速調整清單結構。',
        '讓整理流程更直覺、流暢。',
      ],
    },
    mediaType: 'video',
    mediaPath: '/instruction/7.mp4',
  },
  {
    id: 8,
    title: '08. 其他操作',
    content: {
      subtitle: '完整管理功能',
      paragraphs: [],
      lists: [
        {
          title: '清單操作：',
          items: [
            '開啟清單',
            '刪除重複分頁（與其他清單比對）',
            '合併清單',
            '刪除清單',
          ],
        },
        {
          title: '群組操作：',
          items: [
            '釘選群組',
            '開啟群組',
            '變更顏色',
            '移動至其他清單',
            '刪除群組',
          ],
        },
        {
          title: '分頁操作：',
          items: [
            '釘選分頁',
            '複製網址',
            '編輯名稱或備註',
            '移動至其他清單',
            '刪除分頁',
          ],
        },
      ],
    },
    mediaType: 'image',
    mediaPath: '/instruction/8.png',
  },
  {
    id: 9,
    title: '09. 一鍵暫存網址',
    content: {
      subtitle: '隨時快速收藏',
      paragraphs: [
        '在任何網頁上對網址點擊右鍵，即可將分頁存入「暫存清單」。',
        '暫存的分頁會顯示在套件頁面的暫存清單中。',
        '之後可再透過「移動」功能，整理到其他正式清單。',
      ],
    },
    mediaType: 'image',
    mediaPath: '/instruction/9.png',
  },
];

export default function Instructions() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [padding, setPadding] = useState({ left: '1rem', right: '1rem' });
  const currentInstruction = instructions[currentIndex];

  useEffect(() => {
    const updatePadding = () => {
      if (window.innerWidth >= 1024) {
        setPadding({ left: '4rem', right: '4rem' });
      } else if (window.innerWidth >= 640) {
        setPadding({ left: '1.5rem', right: '1.5rem' });
      } else {
        setPadding({ left: '1rem', right: '1rem' });
      }
    };

    updatePadding();
    window.addEventListener('resize', updatePadding);
    return () => window.removeEventListener('resize', updatePadding);
  }, []);

  const handlePrevious = () => {
    setCurrentIndex((prev) => (prev === 0 ? instructions.length - 1 : prev - 1));
  };

  const handleNext = () => {
    setCurrentIndex((prev) => (prev === instructions.length - 1 ? 0 : prev + 1));
  };

  const handleDotClick = (index: number) => {
    setCurrentIndex(index);
  };

  return (
    <section 
      className="h-screen flex items-end bg-white" 
      style={{ 
        paddingLeft: padding.left, 
        paddingRight: padding.right,
        paddingBottom: '1rem'
      }}
    >
      <div className="w-full mx-auto">
        {/* 標題 */}
        <h2 
          className="text-3xl sm:text-4xl font-bold text-gray-900 text-center"
          style={{ marginBottom: '2.5rem' }}
        >
          Extension Instructions
        </h2>

        {/* 兩欄布局 */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8 lg:gap-12 items-center">
          {/* 左欄：圖片/影片 */}
          <div className="flex flex-col items-center lg:col-span-3">
            <div className="w-full bg-gray-100 rounded-lg overflow-hidden flex items-center justify-center" style={{ aspectRatio: '1600/1200', maxWidth: '1600px', maxHeight: '1200px' }}>
              {currentInstruction.mediaType === 'image' ? (
                <Image
                  src={currentInstruction.mediaPath}
                  alt={currentInstruction.title}
                  width={1600}
                  height={1200}
                  className="object-contain w-full h-full"
                />
              ) : (
                <video
                  src={currentInstruction.mediaPath}
                  autoPlay
                  loop
                  muted
                  playsInline
                  width={1600}
                  height={1200}
                  className="w-full h-full object-contain"
                  style={{ maxWidth: '1600px', maxHeight: '1200px' }}
                >
                  您的瀏覽器不支援影片播放。
                </video>
              )}
            </div>

            {/* 切換按鈕 */}
            <div className="flex items-center justify-center gap-4" style={{ marginTop: '1rem' }}>
              <button
                onClick={handlePrevious}
                className="p-2 rounded-full hover:bg-gray-200 transition-colors"
                aria-label="上一頁"
              >
                <ChevronLeft className="w-6 h-6 text-gray-700" />
              </button>

              {/* 點點指示器 */}
              <div className="flex items-center gap-2">
                {instructions.map((_, index) => (
                  <button
                    key={index}
                    onClick={() => handleDotClick(index)}
                    className={`w-2 h-2 rounded-full transition-all ${
                      index === currentIndex
                        ? 'bg-blue-600 w-8'
                        : 'bg-gray-300 hover:bg-gray-400'
                    }`}
                    aria-label={`前往第 ${index + 1} 頁`}
                  />
                ))}
              </div>

              <button
                onClick={handleNext}
                className="p-2 rounded-full hover:bg-gray-200 transition-colors"
                aria-label="下一頁"
              >
                <ChevronRight className="w-6 h-6 text-gray-700" />
              </button>
            </div>
          </div>

          {/* 右欄：功能說明 */}
          <div className="flex flex-col justify-center lg:col-span-2">
            {/* 大標：標題（編號部分使用漸層色） */}
            <h3 className="text-4xl font-bold" style={{ marginBottom: '2rem' }}>
              <span className="bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
                {currentInstruction.title}
              </span>
            </h3>
            
            {/* 內容 */}
            <div className="text-gray-700 leading-relaxed">
              {/* 小標：副標題 */}
              {currentInstruction.content.subtitle && (
                <p className="text-2xl font-bold text-gray-900" style={{ marginBottom: '2rem' }}>
                  {currentInstruction.content.subtitle}
                </p>
              )}
              
              {/* 內文段落 */}
              {currentInstruction.content.paragraphs.map((paragraph, index) => (
                <p key={index} className="whitespace-pre-line"  style={{ marginBottom: '1rem' }}>
                  {paragraph}
                </p>
              ))}
              
              {/* 列表 */}
              {currentInstruction.content.lists && currentInstruction.content.lists.map((list, listIndex) => (
                <div key={listIndex} className="mb-4">
                  <p className="font-bold text-gray-900" style={{ marginTop: '1rem' }}>{list.title}</p>
                  <ul className="grid grid-cols-2 gap-x-4 gap-y-1" style={{ marginLeft: '1rem' }}>
                    {list.items.map((item, itemIndex) => (
                      <li key={itemIndex} className="list-disc">{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

