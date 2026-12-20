# 蕭鎧物理x蕭騏地科 — 教育品牌官網暨課程商城

純靜態網站（HTML5、CSS3、原生 JavaScript ES Modules、JSON），部署於 GitHub Pages，不使用後端、資料庫或前端框架。
依 [spec.md](spec.md) V2 實作。

> **目前為展示版本**（`data/site.json` 的 `previewMode: true`）：師資姓名依截圖暫錄、商品皆為「展示範例」、價格全部為「洽詢」，榮譽榜無資料。正式上線前請完成文末的「上線前待業主確認事項」。

---

## 功能總覽

| 頁面 | 路徑 | 重點 |
| --- | --- | --- |
| 首頁 | `index.html` | 品牌主視覺、年級快捷入口、平台優勢、師資預覽、精選商品、學習資源、榮譽榜預覽、FAQ 預覽、聯絡資訊 |
| 師資介紹 | `teachers.html` | 五個科目入口（物理／地科／化學／生物／國文）篩選、教師卡片 |
| 教師詳細 | `teacher.html?id=…` | 照片、科目、已核實學經歷、教學特色、試聽、相關商品＋排序 |
| 所有商品 | `courses.html` | 年級／科目／考試類型／關鍵字篩選、六種排序、結果數、空狀態、URL 保存狀態 |
| 商品詳細 | `course.html?id=…` | 麵包屑、主圖＋縮圖、價格、狀態、加入購物袋、外部報名、免費試聽、課程介紹／適合對象／課綱／教材／觀看期限／相關商品／FAQ |
| 全站搜尋 | `search.html?q=…` | 課程、師資、FAQ 分組結果 |
| 購物袋 | `cart.html` | localStorage 購物袋、數量、移除、清空、已知價格小計、洽詢另列、複製清單 |
| 榮譽榜 | `honors.html` | 年度／考試類型／科目篩選；無資料顯示「成果整理中」 |
| 常見 QA | `faq.html` | 原生 `details/summary`，七大分類，待確認政策明確標示 |
| 商品管理預覽 | `admin-preview.html` | 本機工具：新增、編輯、刪除、排序、封面選檔預覽、JSON 匯入／匯出、驗證 |

**全站共用**：Header（手機：左漢堡選單、中品牌、右購物袋；下方全寬圓角搜尋欄）、搜尋建議（最多 6 筆、防抖 200ms、方向鍵／Enter／Escape 操作）、Footer（LINE／IG／YouTube 未設定則隱藏）。

**排列方式**（`sort=` 保存在 URL）：

| 值 | 名稱 | 規則 |
| --- | --- | --- |
| `featured`（預設） | 特色 | `featured` 優先，再依 `sortOrder` 升冪 |
| `newest` | 最新上架 | `publishedAt` 降冪，無日期置末 |
| `oldest` | 最早上架 | `publishedAt` 升冪，無日期置末 |
| `price-asc` | 價格由低到高 | 「洽詢」置末 |
| `price-desc` | 價格由高到低 | 「洽詢」置末 |
| `name` | 商品名稱 | `Intl.Collator('zh-Hant-TW')` |

同值一律以 `sortOrder`、`id` 穩定排序。先篩選再排序，切換排序不清除篩選；重新整理與返回上一頁都會從 URL 恢復狀態。

---

## 專案結構

```
/
├─ index.html  teachers.html  teacher.html  courses.html  course.html
├─ search.html  cart.html  honors.html  faq.html  admin-preview.html
├─ assets/
│  ├─ css/   base.css（變數、重設、無障礙）  layout.css（版面、Header、Footer、網格）  components.css（元件）
│  ├─ js/
│  │  ├─ app.js             進入點：共用 Header/Footer、漢堡選單、頁面分派；首頁、榮譽榜、FAQ
│  │  ├─ data.js            JSON 載入、分類定義、正規化、資料驗證
│  │  ├─ ui.js              DOM 工具（textContent 渲染）、URL 驗證、價格格式
│  │  ├─ search.js          搜尋比對、共用搜尋欄與建議、search.html
│  │  ├─ sort.js            六種排序與排序下拉元件
│  │  ├─ courses.js         商品卡片、商品列表、商品詳細
│  │  ├─ teachers.js        教師卡片、師資介紹
│  │  ├─ teacher-detail.js  教師詳細
│  │  ├─ cart.js            購物袋模型與 cart.html
│  │  └─ admin.js           商品管理預覽（只在 admin-preview.html 動態載入）
│  └─ images/                  所有圖片（擺放規則見下一節）
│     ├─ favicon.svg  hero.svg  placeholder.svg   全站共用：網站圖示、首頁主視覺、商品預設圖
│     ├─ covers/                科目預設封面（physics.svg、earth.svg…；商品沒有專屬封面時使用）
│     ├─ courses/               商品專屬封面與內頁圖（<商品id>-cover.jpg、<商品id>-1.jpg…，需要時建立）
│     ├─ teachers/              教師照片（<教師id>.jpg，例：xiao-kai.jpg）＋ placeholder.svg 示意圖
│     ├─ honors/                榮譽榜圖片（需授權，需要時建立）
│     └─ brand/                 品牌 Logo（業主授權素材，需要時建立）
├─ data/  site.json  teachers.json  courses.json  honors.json  faq.json
├─ tests/ unit.test.js  run-node.mjs  index.html  validate-data.mjs  e2e-cdp.mjs
├─ .github/workflows/pages.yml   GitHub Pages 自動部署（排除管理頁與測試）
├─ README.md
└─ spec.md
```

所有連結與資源皆使用**相對路徑**，可直接部署在 `https://<帳號>.github.io/<儲存庫>/` 子路徑下。

### 圖片擺放規則

圖片一律放在 `assets/images/` 底下對應資料夾，再到 JSON 填入路徑（從專案根目錄算起、不加 `/` 開頭）。**不要放在專案根目錄**，否則部署時不會被複製。

| 用途 | 放這裡 | 檔名規則 | 填到哪裡 | 建議尺寸 |
| --- | --- | --- | --- | --- |
| 教師照片 | `assets/images/teachers/` | `<教師id>.jpg`，例：`xiao-kai.jpg` | `teachers.json` → `photo` | 正方形，至少 600×600 |
| 商品封面 | `assets/images/courses/` | `<商品id>-cover.jpg` | `courses.json` → `cover` | 16:9，至少 1200×675 |
| 商品內頁縮圖 | `assets/images/courses/` | `<商品id>-1.jpg`、`-2.jpg`… | `courses.json` → `images[]` | 16:9，至少 1200×675 |
| 科目預設封面 | `assets/images/covers/` | `<科目>.svg` | 程式自動使用 | — |
| 榮譽榜 | `assets/images/honors/` | `<年度>-<序號>.jpg` | `honors.json` | 需取得授權 |
| 品牌 Logo | `assets/images/brand/` | `logo.svg` 或 `logo.png` | `site.json` → `logo` | 透明背景，高度至少 72px |

- 格式：照片用 JPG／WebP，Logo、插圖用 SVG／PNG；單張建議 500KB 以內。
- 檔名只用**小寫英文、數字、連字號**，不要用中文、空白或大寫（GitHub Pages 區分大小寫）。
- 換照片時沿用同一個檔名直接覆蓋，就不用改 JSON。
- 放好後執行 `node tests/validate-data.mjs`，路徑錯誤或檔案不存在會列出來。

---

## 本機預覽

ES Modules 與 `fetch` 無法在 `file://` 下運作，請用本機伺服器：

```bash
cd <專案資料夾>
python -m http.server 8000
# 開啟 http://localhost:8000/
```

---

## 資料維護（JSON）

新增或修改內容**只需編輯 `data/*.json` 與放入圖片**，不需要改 HTML。

### 商品 `data/courses.json`（陣列）

```json
{
  "id": "g10-physics-2027",
  "title": "高一物理基礎課程",
  "grade": 10,
  "subject": "physics",
  "examType": null,
  "teacherId": "xiao-kai",
  "productType": "video",
  "price": 6800,
  "currency": "TWD",
  "cover": "assets/images/courses/g10-physics-2027-cover.jpg",
  "images": [],
  "description": "課程說明",
  "audience": ["高一學生"],
  "syllabus": ["單元一", "單元二"],
  "materials": ["講義 PDF"],
  "durationMinutes": 1200,
  "accessPeriod": "購買後 12 個月",
  "trialUrl": "https://…",
  "purchaseUrl": "https://…",
  "status": "published",
  "featured": false,
  "sortOrder": 10,
  "publishedAt": "2027-01-05T10:00:00+08:00",
  "tags": ["高一", "自然"],
  "maxQuantity": null
}
```

| 欄位 | 說明 |
| --- | --- |
| `id` | 唯一、小寫英數與 `-`，會出現在網址 |
| `grade` | `10` 高一基礎奠定、`11` 高二實力養成、`12` 高三衝刺搶分 |
| `subject` | `physics` 物理、`earth` 地科、`chemistry` 化學、`biology` 生物、`chinese` 國文 |
| `examType` | `gsat` 學測複習、`ast` 分科測驗、`null` 一般課程 |
| `productType` | `video` 影音課程、`handout` 紙本講義、`ebook` 電子教材、`bundle` 課程套組 |
| `price` | 0 以上數字；**未定價請填 `null`**，前台顯示「洽詢」。不得填入假價格 |
| `status` | `published` 公開；`closed` 已下架（不出現在列表／搜尋，詳情頁與購物袋標示不可購買）；`draft` 草稿（**不得放入公開檔**） |
| `trialUrl` / `purchaseUrl` | 只接受 `https://`；`null` 時不顯示按鈕 |
| `maxQuantity` | 購物袋上限。影音課程與電子教材固定 1 份；紙本講義預設 5；套組預設 1 |
| `publishedAt` | ISO 8601 或 `null`（排序時置末） |

### 教師 `data/teachers.json`

`id`、`name`、`nameConfirmed`（姓名是否經業主確認）、`subjects[]`（可多科）、`photo`（經授權照片路徑，`null` 顯示示意圖）、`bio`、`highlights[]`、`education[]` / `experience[]`（**僅填已核實資料**）、`trialUrl`、`published`、`sortOrder`。

### 站點 `data/site.json`

`brandName`（固定「蕭鎧物理x蕭騏地科」）、`tagline`、`logo`（業主授權素材路徑，`null` 使用文字品牌）、`previewMode`、`trialUrl`（首頁「免費試聽」，未設定時連到試聽說明）、`socialLinks.{line,instagram,youtube}`、`contact.{email,phone,consultUrl,registerUrl}`、`legalInfo`、`resources[]`（學習資源，`url` 為 `null` 時顯示「即將提供」）。

### 榮譽榜 `data/honors.json`

`id`、`year`、`examType`、`subject`、`displayName`（預設匿名化，如「王同學」）、`result`、`published`。
**授權證明、聯絡方式、分數明細等不得放入公開 JSON**（驗證腳本會擋下可疑欄位名稱）。

### 常見 QA `data/faq.json`

`id`、`category`（如何選課／試聽方式／教材配送／觀看期限／付款方式／退費規則／聯絡客服）、`question`、`answer`、`pending`（`true` 顯示「待確認」）、`sortOrder`、`published`。

---

## 商品管理預覽（`admin-preview.html`）

1. 本機啟動伺服器後開啟 `http://localhost:8000/admin-preview.html`。
2. 首次會載入 `data/courses.json`；之後的修改自動存在瀏覽器 localStorage（`xiaokai-admin-draft-v1`，只含展示資料）。
3. 可新增、編輯、刪除、上下移動排序，表單即時預覽前台卡片；儲存前會驗證欄位。
4. **封面**：只接受 JPEG／PNG／WebP、5MB 以內，拒絕 SVG（同時檢查檔頭）。圖片只在瀏覽器預覽，工具會自動填入路徑 `assets/images/courses/<id>-cover.<副檔名>`，並提供「下載此圖片檔」連結；請把該檔放到 `assets/images/courses/`。
5. **匯出公開 courses.json**：自動排除草稿、依排序值排列、有錯誤時阻擋匯出。用它取代 `data/courses.json`。
6. **匯出完整草稿**：產生 `courses.drafts.json`（含草稿）供自己保存，已列入 `.gitignore`，**不要提交**。
7. **匯入 JSON**：JSON 語法錯誤、非陣列、ID 重複會被拒絕並提示；欄位錯誤會在列表以 ⚠ 標示。

> ⚠️ 這不是安全後台：無法修改 GitHub 上的檔案，也不放任何 Token、密碼或付款金鑰。正式上架流程是「匯出 JSON ＋ 圖片 → commit → push」。使用內建的 GitHub Actions 部署時，本頁不會被發布。

---

## AI Coding 維護流程

1. 告訴 AI 要新增或修改的課程名稱、價格、科目、圖片路徑。
2. AI 只修改對應 JSON 及必要圖片，不改動共用版型。
3. 執行驗證：`node tests/validate-data.mjs`（ID 唯一、教師關聯、價格非負、圖片檔存在、連結為 https、無草稿）。
4. 本機以 `python -m http.server 8000` 預覽。
5. 人工確認後 commit、push，GitHub Pages 自動重新部署。

---

## 測試

| 類型 | 指令 | 內容 |
| --- | --- | --- |
| 單元測試（Node） | `node tests/run-node.mjs` | 40 項：六種排序與穩定性、搜尋（AND、大小寫、全形、特殊字元、草稿排除）、篩選＋排序交集、URL 狀態、購物袋（上限、下架、價格變更、損毀資料、儲存備援）、資料驗證、URL 安全、圖片檢查、匯入匯出 |
| 單元測試（瀏覽器） | 開啟 `http://localhost:8000/tests/` | 與上方相同的測試在瀏覽器執行 |
| 資料驗證 | `node tests/validate-data.mjs` | 驗證 `data/*.json`，列出待確認提醒 |
| 端對端＋RWD | 見下方 | 76 項：10 頁 × 6 種寬度無水平溢出與 Header 重疊、選單、搜尋、篩選排序、詳細頁 ID 處理、購物袋、載入失敗、管理預覽 |

Node 僅用於開發測試，網站本身沒有任何 Node／npm 依賴。

**端對端測試**（使用本機 Chrome，無第三方套件；在**專案上一層**啟動伺服器以模擬 GitHub Pages 子路徑）：

```bash
# 終端機 1：在專案的上一層資料夾
python -m http.server 8765
# 終端機 2
chrome --headless=new --remote-debugging-port=9333 --user-data-dir=<暫存資料夾>
# 終端機 3：在專案資料夾
BASE_URL=http://127.0.0.1:8765/<專案資料夾名稱>/ node tests/e2e-cdp.mjs
```

### 手動驗收清單（對應規格 §15、§23）

- [ ] 320、375、390、768、1440px 下搜尋欄、排序、漢堡選單、購物袋不重疊、不水平溢出
- [ ] 手機漢堡選單可開關（點背景、Escape、關閉鈕），鍵盤 Tab 不會跑出選單
- [ ] 五個主選單完整：首頁、師資介紹、所有商品、榮譽榜、常見 QA
- [ ] 搜尋「物理」找到物理課程與師資；空字串提示、特殊字元與無結果不出錯
- [ ] 搜尋建議最多 6 筆，方向鍵可選、Escape 可關閉
- [ ] 年級＋科目篩選後切換六種排序結果仍符合篩選；洽詢價格置末；重新整理與返回上一頁恢復狀態
- [ ] 高二顯示「課程規劃中」；可清除全部條件
- [ ] 商品／教師詳細頁：正常、缺少 ID、無效 ID、已下架皆正確處理並提供返回入口
- [ ] 購物袋：新增、上限、數量、移除、清空、重新整理保留；已下架商品標示不可購買；未知價格不計入小計
- [ ] 瀏覽器停用 Cookie／網站資料時，購物袋顯示「只保留在此分頁／此頁面」提示
- [ ] 在 `data/courses.json` 新增一筆合法商品後，無須修改 HTML 即出現在列表、搜尋與詳情
- [ ] 管理預覽可匯入、編輯、匯出 JSON；匯入錯誤格式有提示；SVG 與超過 5MB 圖片被拒
- [ ] 未設定的社群、試聽、報名連結不出現按鈕
- [ ] 將 `data/courses.json` 暫時改名，各頁顯示「資料載入失敗」
- [ ] 部署後以 `https://<帳號>.github.io/<儲存庫>/` 開啟，各頁與圖片正常

---

## 部署到 GitHub Pages

### 方式 A：GitHub Actions（建議，會排除管理預覽頁）

1. 建立 GitHub 儲存庫並推送：
   ```bash
   git init
   git add .
   git commit -m "Initial site"
   git branch -M main
   git remote add origin https://github.com/<帳號>/<儲存庫>.git
   git push -u origin main
   ```
2. 儲存庫 **Settings → Pages → Build and deployment → Source** 選 **GitHub Actions**。
3. 每次 push 到 `main`，[.github/workflows/pages.yml](.github/workflows/pages.yml) 會：執行單元測試 → 驗證資料 → 只複製公開頁面、`assets/`、`data/`（移除 `admin.js`、`admin-preview.html`、`tests/`、`spec.md`）→ 發布。任一測試失敗就不會部署。
4. 網址：`https://<帳號>.github.io/<儲存庫>/`（Actions 頁面的 deploy 步驟也會顯示）。

### 方式 B：直接從分支發布

**Settings → Pages → Source** 選 **Deploy from a branch**，Branch 選 `main`、資料夾 `/ (root)`。
此方式會一併發布 `admin-preview.html` 與 `tests/`（已設 `noindex`，但仍可被開啟）。若採用此方式，建議另建只含公開檔案的 `gh-pages` 分支，或在發布前刪除管理頁。

### 自訂網域（選用）

在 Settings → Pages 設定 Custom domain，並依 GitHub 說明設定 DNS；勾選 Enforce HTTPS。

---

## 安全、隱私與內容原則

- 所有資料文字以 `textContent` 渲染，不使用 `innerHTML` 插入資料；外部連結只接受 `https://` 並加上 `rel="noopener noreferrer"`；圖片路徑拒絕 `javascript:`、`data:`、絕對路徑與 `..`。
- 購物袋只存商品 ID 與數量（`xiaokai-cart-v1`），不存姓名、電話或支付資訊；不建立訂單、不處理付款、不保留名額。
- 不收集學生個資；不將授權證明、付費教材或私密資料放入公開儲存庫。
- 不使用假倒數、假折扣、虛構評價、熱銷排名或保證升學文案；結構化資料（JSON-LD）只在 `previewMode: false`、商品公開且有真實價格時輸出。
- 圖片皆為原創中性插圖，不使用其他教育品牌的標誌、圖片或文案。
- 真正的會員、金流、訂單、授權影音與管理權限需另立規格並建置後端（規格 P2），不得以純前端模擬。

---

## 上線前待業主確認事項

- [ ] 教師正式姓名與拼寫（目前暫錄：蕭鎧（物理＋地科）、吳敵、張好、郭懿），確認後將 `nameConfirmed` 設為 `true`
- [ ] 教師授權照片（蕭鎧已提供，但只有 150×150，建議換 600×600 以上）、簡介、已核實學經歷與教學特色
- [ ] 品牌 Logo 授權素材（填入 `site.json` 的 `logo`）
- [ ] 正式課程內容、價格、時數、觀看期限、教材，並移除所有「展示範例」商品
- [ ] 試聽、外部報名連結；Instagram（LINE@、YouTube、課程回饋單已設定）
- [ ] 教材配送、付款方式、退費規則等政策（目前 FAQ 標示「待確認」）
- [ ] 經授權且核實的榮譽榜資料
- [ ] 以上完成後，將 `site.json` 的 `previewMode` 改為 `false`（移除展示版本提示）
