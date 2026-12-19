# 開發過程紀錄 — 蕭愷物理官網暨課程商城

本文件記錄依 [spec.md](spec.md) 開發本網站的過程：需求解讀、架構決策、實作順序、測試方法、發現並修正的問題，以及尚待確認事項。
使用方式與資料維護請見 [README.md](README.md)。

- 開發日期：2026-12-20
- 技術：HTML5、CSS3、原生 JavaScript ES Modules、JSON、GitHub Pages（無框架、無後端、無 npm 依賴）

---

## 1. 需求解讀

完整閱讀 spec.md（V2）後，整理出以下必須實作的範圍：

| 規格章節 | 內容 | 對應實作 |
| --- | --- | --- |
| §3、§10、§22 | 10 個頁面 | `index`、`teachers`、`teacher`、`courses`、`course`、`search`、`cart`、`honors`、`faq`、`admin-preview` |
| §4 | 配色、字型、1200px 內容寬、桌面三欄／平板兩欄／手機一欄 | `assets/css/base.css` 設計變數、`layout.css` 網格 |
| §6 | 五個科目入口、教師卡片欄位、不得編造學經歷 | `teachers.js`、`data/teachers.json` |
| §7、§19 | 年級／科目／考試類型篩選、六種排序、URL 保存狀態 | `courses.js`、`sort.js` |
| §8 | 榮譽榜只顯示授權核實資料，無資料顯示「成果整理中」 | `app.js`（initHonors）、`data/honors.json` |
| §9 | FAQ 使用 details/summary、七大分類、未確認標示待確認 | `app.js`（initFaq）、`data/faq.json` |
| §11 | 資料模型；草稿不得公開 | `data.js` 正規化與驗證 |
| §12 | 管理預覽：新增、編輯、刪除、排序、封面、匯入匯出 | `admin.js` |
| §14 | SEO、無障礙、textContent 渲染、https 連結驗證 | `ui.js`、各頁 meta |
| §18 | 全站共用搜尋欄、建議最多 6 筆、防抖 200ms、多關鍵字 AND | `search.js` |
| §20 | 商品與教師詳細頁、手機固定操作列 | `courses.js`、`teacher-detail.js` |
| §21 | localStorage 購物袋 `xiaokai-cart-v1` | `cart.js` |
| §15、§23 | 驗收與測試 | `tests/` |

### 「不得虛構」原則的處理

規格多處要求不可捏造資料，這是本專案最重要的限制，處理方式如下：

- **價格**：所有商品 `price: null`，前台顯示「價格洽詢」，購物袋不計入小計。
- **師資**：姓名依截圖暫錄（蕭愷、蕭騏、吳敵、張好、郭懿），加上 `nameConfirmed: false` 並在前台顯示「姓名暫錄・待確認」；照片使用示意圖；學經歷與教學特色留空並顯示「待提供」。
- **商品**：標題一律加上「（展示範例）」；課綱只有高一物理暫列 108 課綱必修主題並標註「暫列」。
- **榮譽榜**：`honors.json` 為空陣列，顯示「成果整理中」。
- **FAQ**：付款、退費、配送等政策標示「待確認」，不自行承諾。
- **連結**：社群、試聽、報名連結皆為 `null`，前台不顯示按鈕。
- **圖片**：全部是原創 SVG 中性插圖，不使用其他教育品牌素材。
- **展示提示**：`site.json` 設 `previewMode: true`，全站顯示展示版本提示；JSON-LD 結構化資料只在非展示模式且有真實價格時輸出。

---

## 2. 架構決策

| 決策 | 理由 |
| --- | --- |
| 每頁 `<body data-page="…">`，共用單一進入點 `app.js` 分派 | 共用 Header／Footer／搜尋欄只需維護一處 |
| Header、Footer 由 JS 渲染；主視覺與標題寫在 HTML | 共用元件一致，同時保留首屏內容與 SEO |
| 資料一律透過 `el()` 輔助函式以 `textContent` 輸出，全專案無 `innerHTML` | 符合 §14，避免 JSON 內容造成 HTML 注入 |
| 所有路徑使用相對 URL，拒絕 `/` 開頭與 `..` | GitHub Pages 專案子路徑可正常運作 |
| 篩選、搜尋、排序寫成不碰 DOM 的純函式 | 可在 Node 與瀏覽器共用同一套單元測試 |
| 分類（年級、科目、考試類型、商品類型）定義在 `data.js` | 屬結構設定；內容（商品、價格、圖片）全由 JSON 維護 |
| 商品狀態分 `published`／`closed`／`draft` | `closed` 用於「下架」：不出現在列表與搜尋，但詳情頁與購物袋可標示不可購買 |
| `admin.js` 只在管理頁以動態 `import()` 載入 | 部署時移除管理檔案，其他頁面不受影響 |
| 購物袋儲存層：localStorage → sessionStorage → 記憶體 | 符合 §23「停用 localStorage 時提供備援或提示」 |
| 新增 `ui.js` 共用工具模組（規格未列） | 避免各模組重複實作 DOM 與格式化邏輯，未改變技術架構 |

---

## 3. 實作順序

1. **資料與素材**：`data/site.json`、`teachers.json`、`courses.json`（12 筆展示商品，含 1 筆已下架）、`honors.json`、`faq.json`；以腳本產生原創 SVG（科目封面、預設圖、教師示意圖、首頁插圖、favicon）。
2. **CSS**：`base.css`（設計變數、重設、焦點樣式、減少動態）→ `layout.css`（Header、手機抽屜選單、網格、Footer）→ `components.css`（按鈕、搜尋、卡片、篩選 chips、購物袋、FAQ、管理介面）。
3. **JS 模組**：`ui.js` → `data.js` → `sort.js` → `search.js` → `cart.js` → `courses.js` → `teachers.js` → `teacher-detail.js` → `app.js` → `admin.js`。
4. **HTML**：以同一個樣板產生 10 個頁面，確保 head、skip link、掛載點、noscript 一致，各頁有獨立 title 與 description。
5. **測試**：單元測試 → 資料驗證 → 端對端與 RWD 測試。
6. **部署與文件**：GitHub Actions workflow、`.gitignore`、`.nojekyll`、README。

---

## 4. 主要功能實作重點

### 全站搜尋（search.js）
- 正規化：NFKC（全形轉半形）、轉小寫、合併空白、清除前後空白，長度上限 100 字。
- 多關鍵字 AND：每個關鍵字都必須出現在比對文字中（標題、說明、標籤、科目中英文、年級、考試類型、教師姓名）。
- 只搜尋 `published` 商品與已發布教師／FAQ，草稿與已下架不會出現。
- 建議清單：防抖 200ms、最多 6 筆、`role="combobox"` + `listbox`、方向鍵選擇、Enter 前往、Escape 關閉。
- 在商品列表頁送出時不跳頁，改為與目前篩選條件交集。

### 商品列表（courses.js + sort.js）
- 篩選狀態 `grade`、`subject`、`exam`、`q`、`sort` 全部保存在 URL query；無效值自動忽略。
- 先篩選再排序；六種排序的同值都以 `sortOrder`、`id` 穩定排序，洽詢價格與無日期商品置末。
- 手機篩選面板可收合，桌面固定展開於側欄；排序下拉在手機版靠右。
- 高二沒有商品時顯示「高二課程規劃中」，其他無結果顯示清除條件按鈕。

### 詳細頁
- 商品：麵包屑、主圖＋縮圖切換、資訊表、加入購物袋、外部報名／免費試聽（有 https 連結才顯示）、課程介紹／適合對象／課綱／教材／觀看期限／相關商品／FAQ；無資料區塊標示「待提供」。
- 手機底部固定操作列，保留 `safe-area-inset-bottom` 並為內容預留底部空間。
- 缺少 ID、無效 ID、草稿顯示「找不到商品」與返回入口；已下架顯示警示並停用加入按鈕。

### 購物袋（cart.js）
- 只存 `{ version: 1, items: [{ id, qty }] }`。
- 影音課程與電子教材每項限 1 份；紙本講義依 `maxQuantity`（預設 5）。
- 每次開啟都重新比對公開資料：價格以最新資料計算、下架或不存在的商品標示不可購買、超過上限的數量自動修正。
- 損毀或舊版資料安全忽略；提供複製清單、清空、外部報名入口（有設定才顯示）。

### 管理預覽（admin.js）
- 草稿存 localStorage `xiaokai-admin-draft-v1`。
- 儲存前完整驗證：ID 格式與唯一、必填欄位、分類值、教師關聯、價格非負、https 連結、ISO 日期。
- 封面：JPEG／PNG／WebP、5MB 以內、拒絕 SVG，並檢查檔頭位元組防止副檔名偽裝；圖片只在瀏覽器預覽，提供下載連結與建議路徑。
- 匯入：JSON 語法錯誤、非陣列、ID 重複會拒絕並提示；匯出公開檔會排除草稿且有錯誤時阻擋。

---

## 5. 測試方法與結果

| 測試 | 檔案 | 結果 |
| --- | --- | --- |
| 單元測試（Node／瀏覽器共用） | `tests/unit.test.js`、`run-node.mjs`、`index.html` | 40 / 40 通過 |
| 資料驗證 | `tests/validate-data.mjs` | 通過，17 個提醒（5 位教師姓名待確認、12 筆商品未定價） |
| 端對端＋RWD | `tests/e2e-cdp.mjs` | 76 / 76 通過 |

### 端對端測試做法
- 在專案**上一層**啟動 `python -m http.server`，以 `/CramSchool/` 子路徑模擬 GitHub Pages 專案網址。
- 啟動 headless Chrome，透過 DevTools Protocol（Node 內建 WebSocket，無第三方套件）操作頁面。
- 10 頁 × 6 種寬度（320／375／390／768／1024／1440px）檢查：無水平溢出、Header 元件不重疊、搜尋欄存在、無 console 錯誤。
- 功能檢查：漢堡選單開關與 Escape、搜尋建議、空查詢提示、特殊字元與 HTML 注入、六種排序搭配篩選、重新整理與返回上一頁恢復狀態、高二空狀態、詳細頁各種 ID、購物袋完整流程（含已下架與已刪除商品）、FAQ 錨點展開、無效連結檢查、攔截 JSON 請求模擬載入失敗、管理預覽驗證與新增、瀏覽器版單元測試頁。
- 另擷取 375px 與 1440px 截圖進行人工視覺檢查。

### 測試中發現並修正的問題

| 問題 | 發現方式 | 修正 |
| --- | --- | --- |
| 管理預覽儲存後，前台卡片預覽沒有更新 | 端對端測試失敗（預覽價格錯誤） | 儲存成功後呼叫 `updatePreview()` |
| 桌面版篩選面板仍顯示收合符號「－」 | 截圖檢查 | 修正 CSS 選擇器優先順序 |
| 手機版教師卡片照片為整寬正方形，過高 | 截圖檢查 | 手機改為 4:3，平板以上維持 1:1 |
| 展示提示條位於固定 Header 內，佔用手機可視空間 | 截圖檢查 | 移到 Header 外，捲動時自然消失 |

修正後重新執行全部測試，皆通過；並確認 `assets/js` 中沒有任何 `innerHTML`。

---

## 6. 部署設計

- `.github/workflows/pages.yml`：push 到 `main` 時先跑單元測試與資料驗證，通過後只複製公開頁面、`assets/`、`data/` 到 `_site`，移除 `admin.js`，不包含 `admin-preview.html`、`tests/`、`spec.md`，再發布到 GitHub Pages。
- `.gitignore` 排除 `*.drafts.json` 等內部草稿與私密資料。
- `.nojekyll` 讓「從分支發布」時跳過 Jekyll 處理。
- 詳細步驟見 README「部署到 GitHub Pages」。

---

## 7. 待確認事項

### 需求解讀
- 規格寫「蕭愷物理／蕭騏地科」，目前解讀為兩位教師（蕭愷：物理；蕭騏：地科），共 5 位。若為同一位教師教兩科，只需修改 `data/teachers.json`，將 `subjects` 設為 `["physics", "earth"]`。
- 規格 §20 提到的「對 cklll129 的訊息傳達心情／回覆」依規格指示暫不實作。

### 上線前需業主提供
- 教師正式姓名、授權照片、簡介、已核實學經歷
- 品牌 Logo 授權素材
- 正式課程內容、價格、時數、觀看期限，並移除展示範例商品
- 試聽、報名、諮詢與社群連結
- 配送、付款、退費政策
- 經授權核實的榮譽榜資料
- 完成後將 `site.json` 的 `previewMode` 改為 `false`
