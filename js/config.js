export const PUBLIC_GAS_URL =
  'https://script.google.com/macros/s/AKfycbxc8jS3_QbP1g9Y2YEp5BSHUKJdU9lr6TDQcn7E_031GgJdU89q2TqczMXMIpJ6kQi1tQ/exec';

export const ISLAND_URL = 'https://famidoc.github.io/my-ai-island/';
export const ACADEMY_URL = 'https://famidoc.github.io/ai-prompt-academy/';
export const STUDIO_URL = 'https://famidoc.github.io/ai-painting-studio/';

export const CATEGORIES = [
  { key: 'style', label: '畫風媒材', glossaryCat: '畫風媒材', icon: '🎨', color: '#c44d34' },
  { key: 'lighting', label: '光影氛圍', glossaryCat: '光影氛圍', icon: '💡', color: '#b8862b' },
  { key: 'composition', label: '構圖鏡頭', glossaryCat: '構圖鏡頭', icon: '📐', color: '#2b6cb0' },
  { key: 'texture', label: '質感技法', glossaryCat: '質感技法', icon: '🖌️', color: '#2a7b5c' },
  { key: 'palette', label: '色彩情緒', glossaryCat: '色彩情緒', icon: '🌈', color: '#8b469b' },
  { key: 'rendering', label: '進階渲染', glossaryCat: '進階渲染', icon: '💎', color: '#457b9d' }
];

export const BLOCK_GROUPS = [
  { key: 'style', label: '畫風媒材', icon: '🎨' },
  { key: 'lighting', label: '光影氛圍', icon: '💡' },
  { key: 'composition', label: '構圖鏡頭', icon: '📐' },
  { key: 'texture', label: '質感技法', icon: '🖌️' },
  { key: 'palette', label: '色彩情緒', icon: '🌈' },
  { key: 'aspectRatio', label: '畫幅比例', icon: '🖼️' }
];

export const GLOSSARY_CATEGORIES = [
  '畫風媒材',
  '光影氛圍',
  '構圖鏡頭',
  '質感技法',
  '色彩情緒',
  '進階渲染'
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.key, c]));

export const BLOCK_PHRASES = {
  // style
  '透明水彩': { zh: '透明水彩畫風格，層次清透自然', en: 'transparent watercolor painting with delicate translucent washes' },
  '濕式水彩': { zh: '濕式水彩技法，色彩如水霧般柔潤流動', en: 'wet-on-wet watercolor technique with soft flowing pigment blooms' },
  '鋼筆淡彩': { zh: '鋼筆淡彩速寫風格，俐落墨線結合輕盈水彩敷色', en: 'ink and watercolor wash illustration with crisp fountain-pen linework' },
  '水墨寫意': { zh: '現代水墨寫意畫風，墨韻蒼潤並融合東方氣韻', en: 'modern expressive Chinese ink wash painting with poetic brushwork' },
  '厚塗油畫': { zh: '厚塗油畫風格，筆觸飽滿立體且富有戲劇張力', en: 'impasto oil painting with rich sculptural brushwork' },
  '抽象表現': { zh: '現代抽象表現主義風格，以強烈筆觸與色塊傳遞情感', en: 'abstract expressionist artwork driven by dynamic strokes and emotion' },
  '微縮立體模型': { zh: '微縮立體模型（Diorama）移軸攝影風格，呈現精緻微觀世界', en: 'miniature diorama tilt-shift photography revealing an intricate tiny world' },
  '超現實奇幻': { zh: '超現實主義奇幻美學，融合夢境邏輯與破格視覺張力', en: 'surreal fantasy aesthetics blending dreamlike logic and imaginative visual tension' },
  '3D 童話黏土': { zh: '3D 童話黏土定格動畫質感，造型圓潤溫暖如繪本雕塑', en: '3D fairytale claymation style with charming tactile sculpted forms' },
  '極簡主義': { zh: '極簡主義美學，去蕪存菁，只保留最純粹的視覺焦點', en: 'minimalist aesthetic distilled to pure essential forms and calm breathing room' },
  '電影寫實攝影': { zh: '電影級寫實紀實攝影，具備真實光學景深與敘事氛圍', en: 'cinematic photorealistic photography with authentic optics and storytelling mood' },
  '紙藝立體書': { zh: '手工紙雕與立體書微縮工藝風格，紙層立體交疊、陰影分明', en: 'handcrafted layered papercraft pop-up book art with crisp paper-edge shadows' },

  // lighting
  '冷暖色溫對比': { zh: '鮮明的冷暖雙色溫光影對比，冷調環境襯托溫暖主光', en: 'striking warm-versus-cool color temperature contrast lighting' },
  '明暗對照法': { zh: '戲劇性的明暗對照法（Chiaroscuro），深邃陰影雕塑出立體光影', en: 'dramatic chiaroscuro lighting with deep sculptural shadows' },
  '黃金逆光晨曦': { zh: '黃金時刻的溫暖逆光與晨曦勾邊，物體邊緣散發柔亮金暈', en: 'golden hour rim backlight casting a warm luminous halo' },
  '柔和漫射光': { zh: '柔和均勻的自然漫射光，過渡細膩、氛圍溫潤寧靜', en: 'soft diffused natural lighting with gentle tonal transitions' },
  '發光光斑散景': { zh: '夢幻發光微粒與圓潤散景光斑（Bokeh），點綴空靈詩意', en: 'dreamy glowing particles and creamy bokeh light orbs' },
  '水面倒影波光': { zh: '如鏡面般的水面倒影與細碎波光，延伸空間虛實對話', en: 'mirror-like water reflections and shimmering ripples' },
  '體積光丁達爾': { zh: '穿透空氣的體積光與丁達爾光束，營造神聖而有深度的空間感', en: 'volumetric Tyndall light rays cutting through atmospheric mist' },

  // composition
  '極簡大量留白': { zh: '大面積呼吸感留白（Negative Space），聚焦主體並留出詩意空間', en: 'generous negative space framing the subject with poetic quietude' },
  '框架式構圖': { zh: '運用門戶、窗框或自然前景形成框架式構圖，引導視線層層深入', en: 'natural framing composition guiding the eye deep into the scene' },
  '低角度仰視': { zh: '低角度仰視鏡頭，賦予主體宏偉、挺拔或充滿敬畏的視覺張力', en: 'dramatic low-angle upward perspective adding scale and presence' },
  '微距淺景深': { zh: '微距視角搭配極淺景深，焦點銳利清晰、前後景柔焦化開', en: 'macro perspective with razor-thin shallow depth of field and creamy bokeh blur' },
  '主體特寫構圖': { zh: '近距離主體特寫構圖，聚焦神情與關鍵細節，增強畫面張力與情感連結', en: 'intimate close-up framing focusing tightly on expression and key details' },
  '視覺錯位破框': { zh: '巧妙的視覺錯位（Forced Perspective）與破框立體感，打破畫面邊界', en: 'clever forced perspective and fourth-wall-breaking 3D illusion' },
  '廣角全景': { zh: '開闊廣角全景視角，展現壯麗大氣的環境尺度與空間層次', en: 'sweeping wide-angle panoramic perspective capturing grand spatial depth' },

  // palette
  '靛藍與金黃撞色': { zh: '深邃靛藍與琥珀金黃的經典撞色，沉靜夜韻中閃耀溫暖焦點', en: 'rich indigo and luminous amber-gold complementary palette' },
  '低飽和粉彩色調': { zh: '低飽和莫蘭迪粉彩色調，柔和舒緩、具高級文藝氣息', en: 'muted low-saturation pastel palette with calm refined harmony' },
  '黑白局部抽色': { zh: '黑白單色基調搭配單一鮮明局部抽色，產生強烈敘事焦點', en: 'monochrome base with bold selective color accent' },
  '高飽和鮮豔色彩': { zh: '高飽和鮮豔繽紛色彩，充滿生命力與強烈視覺衝擊', en: 'vibrant high-saturation palette bursting with lively color energy' },

  // texture
  '濕畫法暈染': { zh: '水彩自然暈染與柔和滲色邊緣，留下有機水痕', en: 'organic wet-on-wet pigment bleeding and soft water-edge blooms' },
  '潑墨飛白灑點': { zh: '豪邁潑墨、枯筆飛白與細碎顏料灑點，增添手作筆意律動', en: 'expressive ink splatters, dry-brush textures, and organic paint flecks' },
  '粗糙水彩/宣紙肌理': { zh: '清晰可見的冷壓粗糙水彩紙／宣紙纖維肌理', en: 'authentic tactile cold-press watercolor and Xuan paper grain' },
  '刮刀厚塗肌理': { zh: '畫刀厚塗堆疊與垂直拉絲肌理，呈現觸手可及的顏料厚度', en: 'palette-knife heavy impasto ridges and layered pigment texture' },
  'Octane / UE5 3D 渲染': { zh: 'Octane Render / Unreal Engine 5 級物理光影與細膩材質渲染', en: 'Octane Render and Unreal Engine 5 physically accurate lighting and materials' },
  '流體力學飛濺': { zh: '高速凝結的流體力學飛濺與液態光影微粒動態', en: 'high-speed frozen fluid dynamics splashes and suspended droplets' }
};

export const ASPECT_OPTIONS = [
  { ratio: '1:1', label: '1:1 正方形', descZh: '正方形構圖（1:1 比例）', descEn: 'square 1:1 composition' },
  { ratio: '3:4', label: '3:4 直式人像', descZh: '直式人像構圖（3:4 比例）', descEn: 'vertical 3:4 portrait composition' },
  { ratio: '4:5', label: '4:5 社群直幅', descZh: '直式構圖（4:5 比例）', descEn: 'vertical 4:5 composition' },
  { ratio: '9:16', label: '9:16 滿版直立', descZh: '直式長幅構圖（9:16 比例）', descEn: 'tall vertical 9:16 composition' },
  { ratio: '16:9', label: '16:9 寬景電影', descZh: '電影寬螢幕構圖（16:9 比例）', descEn: 'cinematic widescreen 16:9 composition' },
  { ratio: '2:3', label: '2:3 經典攝影', descZh: '經典直式攝影構圖（2:3 比例）', descEn: 'classic vertical 2:3 composition' },
  { ratio: '3:2', label: '3:2 橫幅紀實', descZh: '經典橫式構圖（3:2 比例）', descEn: 'classic horizontal 3:2 composition' },
  { ratio: '4:3', label: '4:3 典雅畫幅', descZh: '橫式畫幅（4:3 比例）', descEn: 'horizontal 4:3 composition' },
  { ratio: '21:9', label: '21:9 史詩超寬', descZh: '超寬史詩全景（21:9 比例）', descEn: 'ultra-wide 21:9 panoramic composition' }
];

export const RANDOM_IDEAS = [
  '雨夜裡在京都木造老屋簷下看書的橘貓，窗內透出暖黃燈光',
  '清晨薄霧中的嘉義阿里山神木與穿過林間的陽光',
  '一個放在舊木桌上的玻璃茶壺，壺內竟然漂浮著一座迷你星雲海島',
  '夕陽西下時騎單車沿著花東海岸線前進的旅人背影',
  '老書店角落堆滿會發光的古書，幾隻紙鶴從書頁裡飛出來',
  '冬夜雪地裡一間亮著溫暖壁爐火光的森林小木屋',
  '暴雨過後的台北老街柏油路水窪，倒映著霓虹招牌與紅傘行人',
  '一位老茶師專注沖泡烏龍茶的特寫，茶煙在逆光中化作山水意境',
  '破開繪本畫框跳出來的立體小狐狸，腳邊散落著水彩顏料',
  '清晨漁港邊停泊的木船，水面倒映著金色朝霞與飛舞的白鷺鷥',
  '深夜太空站窗邊飄浮著一株正在開花的台灣蝴蝶蘭',
  '春日櫻花樹下彈奏大提琴的少女，花瓣隨風化作光點飄散'
];

export const IDEA_THEMES = [
  '台灣日常街景與人文記憶',
  '微型奇幻世界與器物秘境',
  '自然生態與四季節氣',
  '宇宙星際與詩意科幻',
  '古今時空錯置的奇想',
  '動物擬人化生活劇場',
  '東方古典詩詞與山海意境',
  '異國老城與秘密巷弄',
  '深海秘境與發光生物',
  '蒸氣龐克與奇巧機械裝置',
  '美食茶道與手作職人瞬間',
  '建築空間錯視與破框奇想',
  '音樂舞蹈與光影具象化',
  '夢境超現實與反重力日常',
  '未來生態城市與植物共生',
  '懷舊童趣與繪本故事角落'
];

export const IDEA_MOODS = [
  '溫馨治癒',
  '奇幻驚喜',
  '靜謐詩意',
  '幽默反差',
  '史詩壯闊',
  '夢幻懸浮',
  '微觀精巧',
  '懷舊深情',
  '神秘懸疑',
  '生機勃勃'
];

export const RANKS = [
  { minAnswered: 0, title: '初窺畫境', badge: '🌱', desc: '剛踏入雲巔咒語學院，準備探索光影與筆觸的密碼。' },
  { minAnswered: 5, title: '筆墨學徒', badge: '✏️', desc: '已能辨識基礎畫風與構圖語彙，開始掌握咒語節奏。' },
  { minAnswered: 15, title: '光影行者', badge: '🕯️', desc: '對明暗、色溫與景深具備敏銳直覺，創作不再盲人摸象。' },
  { minAnswered: 30, title: '風格獵人', badge: '🧭', desc: '熟悉跨媒材肌理與雙語術語，能從畫作反推整套指令配方。' },
  { minAnswered: 55, title: '咒語建築師', badge: '🏛️', desc: '能精準混搭積木與詞條，為不同 AI 模型量身設計神級 Prompt。' },
  { minAnswered: 90, title: '雲巔宗師', badge: '👑', desc: '洞悉筆法、光影、留白與模型習性，揮灑之間皆成佳作！' }
];

export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

export const RECOMMENDED_GEMINI_MODELS = [
  { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash（🌟 推薦預設：快、創意與平衡度最佳）' },
  { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite（⚡ 最省額度：超快、適合高頻隨機發想）' },
  { id: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen（🚀 Gemini 4 日常高速主力）' },
  { id: 'gemini-4-neon', label: 'gemini-4-neon（🎨 高階文采：大師級擴寫，適合付費／抵用金 Key）' },
  { id: 'gemini-3.5-flash', label: 'gemini-3.5-flash（⚖️ 穩定高速多模態）' },
  { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash（舊版相容，官方已轉導至 3.5-flash-lite）' }
];

const RECOMMENDED_MODEL_MAP = new Map(RECOMMENDED_GEMINI_MODELS.map((m, idx) => [m.id, { ...m, order: idx }]));

function parseModelVersionScore(id) {
  const m = String(id).match(/^gemini-(\d+(?:\.\d+)?)/i);
  return m ? Number.parseFloat(m[1]) || 0 : 0;
}

export function parseAvailableGeminiModels(rawModels) {
  if (!Array.isArray(rawModels)) return [];
  const seen = new Set();
  const parsed = [];

  for (const m of rawModels) {
    if (!m || typeof m !== 'object') continue;
    const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
    if (!methods.includes('generateContent')) continue;

    const id = String(m.name || '').replace(/^models\//, '').trim();
    if (!id.toLowerCase().startsWith('gemini-')) continue;
    if (/embedding|aqa|imagen|veo|tts|native-audio|audio|live|robotics|image-generation|computer-use/i.test(id)) {
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);

    const rec = RECOMMENDED_MODEL_MAP.get(id);
    const displayName = String(m.displayName || '').trim();
    const label = rec
      ? rec.label
      : `${id}${displayName && displayName.toLowerCase() !== id.toLowerCase() ? ` — ${displayName}` : ''}`;

    parsed.push({
      id,
      displayName,
      label,
      recOrder: rec ? rec.order : Number.POSITIVE_INFINITY,
      versionScore: parseModelVersionScore(id)
    });
  }

  parsed.sort((a, b) => {
    if (a.recOrder !== b.recOrder) return a.recOrder - b.recOrder;
    if (a.versionScore !== b.versionScore) return b.versionScore - a.versionScore;
    return a.id.localeCompare(b.id);
  });

  return parsed.map(({ id, displayName, label }) => ({ id, displayName, label }));
}

export function getThumbUrl(islandId, sz = 640) {
  if (!islandId) return '';
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(islandId)}&sz=w${sz}`;
}

export function getThumbFallbackUrl(islandId, sz = 640) {
  if (!islandId) return '';
  return `https://lh3.googleusercontent.com/d/${encodeURIComponent(islandId)}=w${sz}`;
}

export function attachImgFallback(imgEl, islandId, sz = 640) {
  if (!imgEl || !islandId) return;
  imgEl.dataset.fallbackStage = '0';
  imgEl.addEventListener('error', () => {
    const stage = imgEl.dataset.fallbackStage || '0';
    if (stage === '0') {
      imgEl.dataset.fallbackStage = '1';
      imgEl.src = getThumbFallbackUrl(islandId, sz);
    } else if (stage === '1') {
      imgEl.dataset.fallbackStage = '2';
      imgEl.alt = '圖片暫時無法載入';
      imgEl.classList.add('is-broken');
    }
  });
}

export function mapBlockCatToDimension(cat) {
  if (cat === 'style' || cat === 'lighting' || cat === 'composition' || cat === 'texture' || cat === 'palette') {
    return cat;
  }
  return 'rendering';
}

export function mapGlossaryCatToDimension(cat) {
  switch (cat) {
    case '畫風媒材':
      return 'style';
    case '光影氛圍':
      return 'lighting';
    case '構圖鏡頭':
      return 'composition';
    case '質感技法':
      return 'texture';
    case '色彩情緒':
      return 'palette';
    case '進階渲染':
      return 'rendering';
    default:
      return 'style';
  }
}
