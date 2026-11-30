const moduleLoaders = [
  () => import("../modals/AchievementModal.jsx"),
  () => import("../modals/AnnouncementModal.jsx"),
  () => import("../modals/FriendsModal.jsx"),
  () => import("../modals/HouseModal.jsx"),
  () => import("../modals/LeaderboardModal.jsx"),
  () => import("../modals/MailboxModal.jsx"),
  () => import("../modals/MessageBoardModal.jsx"),
  () => import("../modals/PersonalizationModal.jsx"),
  () => import("../modals/RecruitmentModal.jsx"),
  () => import("../modals/ResumeModal.jsx"),
  () => import("../modals/SettingsModal.jsx"),
  () => import("../modals/ShopModal.jsx"),
  () => import("../modals/WarehouseModal.jsx"),
  () => import("../modals/WatchModal.jsx")
];

export async function preloadHomeReady({
  loaders = moduleLoaders,
  timeoutMs = 8000,
  loadFont = (font) => globalThis.document?.fonts?.load(font, "IRIS0123456789明亮校园围棋部")
} = {}) {
  await Promise.all([
    ...loaders.map((load) => loadWithin(load, timeoutMs, "首页窗口加载超时").catch(() => {})),
    ...['400 16px "Sigrika Window Title"', '400 16px "Sigrika Accent Latin"'].map((font) =>
      loadWithin(() => loadFont(font), timeoutMs, "首页字体加载超时"))
  ]);
}

async function loadWithin(load, timeoutMs, message) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(load),
      new Promise((_resolve, reject) => { timer = setTimeout(() => reject(new Error(message)), timeoutMs); })
    ]);
  } finally { clearTimeout(timer); }
}
