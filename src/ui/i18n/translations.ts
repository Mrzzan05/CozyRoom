import type {
  CatalogItem,
  LightingMood,
  MountType,
  PaintSwatch,
  RoomDefinition,
  SecretNote,
  ToolId,
} from '../../core';
import type { LocaleCode, QualityTier, TextScale } from '../../platform';

export interface UiCopy {
  readonly appTitle: string;
  readonly appTagline: string;
  readonly splashContinue: string;
  readonly splashStart: string;
  readonly splashNeighborhood: string;
  readonly splashOfflineBadge: string;
  readonly languageToggleLabel: string;
  readonly languageEnglish: string;
  readonly languagePersian: string;
  readonly neighborhoodTitle: string;
  readonly neighborhoodSubtitle: string;
  readonly neighborhoodMemoryJournal: string;
  readonly neighborhoodRoomsRestored: (done: number, total: number) => string;
  readonly roomStatusCurrent: string;
  readonly roomStatusRestored: string;
  readonly roomStatusInProgress: (percent: string) => string;
  readonly roomStatusNew: string;
  readonly roomActionContinue: string;
  readonly roomActionStart: string;
  readonly roomActionVisit: string;
  readonly roomAutoSaveHint: string;
  readonly close: string;
  readonly done: string;
  readonly keep: string;
  readonly undo: string;
  readonly redo: string;
  readonly checklistTitle: string;
  readonly checklistShort: string;
  readonly checklistTrash: string;
  readonly checklistFixtures: string;
  readonly checklistBoxes: string;
  readonly checklistCleaning: string;
  readonly checklistPainting: string;
  readonly checklistHighlightSpots: string;
  readonly checklistAllDone: string;
  readonly settingsTitle: string;
  readonly settingsLanguage: string;
  readonly settingsTextSize: string;
  readonly settingsTextNormal: string;
  readonly settingsTextLarge: string;
  readonly settingsTextXLarge: string;
  readonly settingsAudio: string;
  readonly settingsMasterAudio: string;
  readonly settingsMusic: string;
  readonly settingsSfx: string;
  readonly settingsAmbience: string;
  readonly settingsQuality: string;
  readonly settingsQualityLow: string;
  readonly settingsQualityMed: string;
  readonly settingsQualityHigh: string;
  readonly settingsHaptics: string;
  readonly settingsReducedMotion: string;
  readonly settingsPerfHud: string;
  readonly settingsRecenterCamera: string;
  readonly settingsReplayGuide: string;
  readonly settingsResetRoom: string;
  readonly settingsOn: string;
  readonly settingsOff: string;
  readonly settingsMuted: string;
  readonly resetTitle: (roomName: string) => string;
  readonly resetBody: (roomName: string) => string;
  readonly resetKeepProgress: string;
  readonly resetConfirm: string;
  readonly catalogTabCatalog: string;
  readonly catalogTabTray: string;
  readonly catalogCloseLabel: string;
  readonly catalogCategoryAll: string;
  readonly catalogCategoryFurniture: string;
  readonly catalogCategoryDecor: string;
  readonly catalogCategoryPlants: string;
  readonly catalogCategoryLighting: string;
  readonly catalogCategoryWalls: string;
  readonly catalogCategoryRugs: string;
  readonly catalogTrayEmpty: string;
  readonly catalogMountFloor: string;
  readonly catalogMountTabletop: string;
  readonly catalogMountWall: string;
  readonly decorDockLabel: string;
  readonly toolsNavLabel: string;
  readonly switchRoomLabel: string;
  readonly photoModeLabel: string;
  readonly photoExit: string;
  readonly photoSave: string;
  readonly photoSaving: string;
  readonly photoPostcardFrame: string;
  readonly photoStampFooter: string;
  readonly photoStampBadge: string;
  readonly moodGroupLabel: string;
  readonly moodCycleLabel: (moodName: string) => string;
  readonly trashAllCleared: string;
  readonly trashCounter: (done: string, total: string) => string;
  readonly findRemainingStain: string;
  readonly findUnpaintedSpot: string;
  readonly paintSwatchesLabel: string;
  readonly selectedInspect: string;
  readonly selectedRotate: string;
  readonly selectedStash: string;
  readonly inspectHeroBadge: string;
  readonly inspectCloseupBadge: string;
  readonly inspectGestureHint: string;
  readonly inspectAutoSpin: string;
  readonly inspectSpinning: string;
  readonly inspectBackToRoom: string;
  readonly inspectFallbackNote: string;
  readonly noteFoundBadge: string;
  readonly noteTabLabel: (num: string) => string;
  readonly notePrev: string;
  readonly noteNext: string;
  readonly noteJournalButton: (count: string) => string;
  readonly celebrationStamp: string;
  readonly celebrationTitle: (roomName: string) => string;
  readonly celebrationBody: string;
  readonly celebrationBefore: string;
  readonly celebrationAfter: string;
  readonly celebrationSharePostcard: string;
  readonly celebrationKeepDecorating: string;
  readonly celebrationNextRoom: string;
  readonly celebrationToNeighborhood: string;
  readonly celebrationBeforeUnavailable: string;
  readonly onboardingBadge: string;
  readonly onboardingDismiss: string;
  readonly onboardingStepUnpack: string;
  readonly onboardingStepTrash: string;
  readonly onboardingStepMop: string;
  readonly onboardingStepPaint: string;
  readonly onboardingStepCrowbar: string;
  readonly onboardingStepDecorate: string;
  readonly dismissTip: string;
  readonly dismissStorageWarning: string;
  readonly toastPhotoShared: string;
  readonly toastPhotoDownloaded: string;
  readonly toastPhotoFailed: string;
  readonly toastPressBackAgain: string;
  readonly toastReturnedNeighborhood: string;
}

const EN_COPY: UiCopy = {
  appTitle: 'Cozy Room',
  appTagline: 'A quiet renovation notebook for lived-in spaces and their memories.',
  splashContinue: 'Continue Restoring',
  splashStart: 'Open Attic Nook',
  splashNeighborhood: 'Neighborhood Map',
  splashOfflineBadge: '100% Offline Notebook',
  languageToggleLabel: 'فارسی',
  languageEnglish: 'English',
  languagePersian: 'فارسی',
  neighborhoodTitle: 'Our Neighborhood',
  neighborhoodSubtitle: 'Every room keeps its own restoration notes and saves automatically.',
  neighborhoodMemoryJournal: 'Memory Notes',
  neighborhoodRoomsRestored: (done, total) => `${done} of ${total} restored`,
  roomStatusCurrent: 'Active',
  roomStatusRestored: 'Restored',
  roomStatusInProgress: (percent) => `In Progress · ${percent}`,
  roomStatusNew: 'New Space',
  roomActionContinue: 'Continue',
  roomActionStart: 'Start Room',
  roomActionVisit: 'Visit Room',
  roomAutoSaveHint: 'Progress saves automatically per room.',
  close: 'Close',
  done: 'Done',
  keep: 'Keep',
  undo: 'Undo',
  redo: 'Redo',
  checklistTitle: 'Restoration Checklist',
  checklistShort: 'Checklist',
  checklistTrash: 'Debris & Trash',
  checklistFixtures: 'Repairs',
  checklistBoxes: 'Moving Boxes',
  checklistCleaning: 'Floor Scrubbing',
  checklistPainting: 'Wall Painting',
  checklistHighlightSpots: 'Highlight Remaining Spots',
  checklistAllDone: 'Everything sparkling clean!',
  settingsTitle: 'Notebook Settings',
  settingsLanguage: 'Language',
  settingsTextSize: 'Text Size',
  settingsTextNormal: '100%',
  settingsTextLarge: '115%',
  settingsTextXLarge: '130%',
  settingsAudio: 'Sound & Atmosphere',
  settingsMasterAudio: 'Master Audio',
  settingsMusic: 'Music',
  settingsSfx: 'SFX',
  settingsAmbience: 'Ambience',
  settingsQuality: 'Graphics Quality',
  settingsQualityLow: 'Low',
  settingsQualityMed: 'Med',
  settingsQualityHigh: 'High',
  settingsHaptics: 'Haptic Feedback',
  settingsReducedMotion: 'Reduced Motion',
  settingsPerfHud: 'Performance HUD',
  settingsRecenterCamera: 'Recenter Camera',
  settingsReplayGuide: 'Show Step Guide',
  settingsResetRoom: 'Reset Current Room',
  settingsOn: 'On',
  settingsOff: 'Off',
  settingsMuted: 'Muted',
  resetTitle: (roomName) => `Reset ${roomName}?`,
  resetBody: (roomName) =>
    `This restores ${roomName} back to its dusty starting state. Other rooms stay safely saved.`,
  resetKeepProgress: 'Keep Progress',
  resetConfirm: 'Reset Room',
  catalogTabCatalog: 'Decor Catalog',
  catalogTabTray: 'Item Tray',
  catalogCloseLabel: 'Close decor catalog',
  catalogCategoryAll: 'All',
  catalogCategoryFurniture: 'Furniture',
  catalogCategoryDecor: 'Decor',
  catalogCategoryPlants: 'Plants',
  catalogCategoryLighting: 'Lighting',
  catalogCategoryWalls: 'Walls',
  catalogCategoryRugs: 'Rugs',
  catalogTrayEmpty:
    'Select any movable piece with Hand and tap Stash to keep it neatly in your tray.',
  catalogMountFloor: 'Floor',
  catalogMountTabletop: 'Tabletop',
  catalogMountWall: 'Wall',
  decorDockLabel: 'Decor',
  toolsNavLabel: 'Renovation tools',
  switchRoomLabel: 'Open Neighborhood & Rooms',
  photoModeLabel: 'Photo & Postcard Mode',
  photoExit: 'Exit Photo',
  photoSave: 'Save Postcard',
  photoSaving: 'Saving…',
  photoPostcardFrame: 'Polaroid Frame',
  photoStampFooter: 'Restored in Cozy Room',
  photoStampBadge: 'COZY ROOM',
  moodGroupLabel: 'Lighting mood',
  moodCycleLabel: (moodName) => `Lighting mood: ${moodName}`,
  trashAllCleared: 'All debris cleared!',
  trashCounter: (done, total) => `Trash Bag: ${done} / ${total}`,
  findRemainingStain: 'Find Remaining Stain',
  findUnpaintedSpot: 'Find Spot',
  paintSwatchesLabel: 'Wall paint swatches',
  selectedInspect: 'Inspect',
  selectedRotate: 'Rotate',
  selectedStash: 'Stash',
  inspectHeroBadge: 'Hero Inspect',
  inspectCloseupBadge: 'Close-Up Inspect',
  inspectGestureHint: 'Drag 360° · Pinch Zoom',
  inspectAutoSpin: 'Auto-Spin',
  inspectSpinning: 'Spinning',
  inspectBackToRoom: 'Back to Room',
  inspectFallbackNote:
    'Drag with one finger to rotate 360° or pinch to inspect the craft up close.',
  noteFoundBadge: 'Found Memory Note',
  noteTabLabel: (num) => `Note ${num}`,
  notePrev: 'Previous note',
  noteNext: 'Next note',
  noteJournalButton: (count) => `Read ${count} discovered notes`,
  celebrationStamp: '100% RESTORED',
  celebrationTitle: (roomName) => `${roomName} Restored!`,
  celebrationBody:
    'Warm timber, quiet light, and a lived-in corner made whole again. Slide to compare Before & After or share your souvenir postcard.',
  celebrationBefore: 'Before',
  celebrationAfter: 'After',
  celebrationSharePostcard: 'Share Postcard',
  celebrationKeepDecorating: 'Keep Decorating',
  celebrationNextRoom: 'Next Room',
  celebrationToNeighborhood: 'Neighborhood',
  celebrationBeforeUnavailable: 'Live restored view',
  onboardingBadge: 'Field Guide',
  onboardingDismiss: 'Hide guide',
  onboardingStepUnpack: 'Tap a sealed cardboard box with Hand to unpack keepsakes.',
  onboardingStepTrash: 'Pick Trash Bag and swipe across scattered debris in one motion.',
  onboardingStepMop: 'Pick Mop and gently scrub the dusty floor stains clean.',
  onboardingStepPaint: 'Pick Roller, choose a warm swatch, and paint the plaster walls.',
  onboardingStepCrowbar: 'Pick Crowbar and tap loose planks 3 times to pry them free.',
  onboardingStepDecorate: 'Open Decor to style the room, or tap Inspect on hero pieces!',
  dismissTip: 'Dismiss tip',
  dismissStorageWarning: 'Dismiss storage warning',
  toastPhotoShared: 'Postcard shared!',
  toastPhotoDownloaded: 'Postcard saved!',
  toastPhotoFailed: 'Unable to save postcard right now.',
  toastPressBackAgain: 'Press Back again to exit Cozy Room.',
  toastReturnedNeighborhood: 'Back to Neighborhood notebook.',
};

const FA_COPY: UiCopy = {
  appTitle: 'اتاق دنج',
  appTagline: 'دفترچه‌ی آرام بازسازی فضاهای واقعی و خاطره‌های پنهانشان.',
  splashContinue: 'ادامه‌ی بازسازی',
  splashStart: 'ورود به اتاق زیرشیروانی',
  splashNeighborhood: 'نقشه‌ی محله',
  splashOfflineBadge: 'کاملاً آفلاین',
  languageToggleLabel: 'EN',
  languageEnglish: 'English',
  languagePersian: 'فارسی',
  neighborhoodTitle: 'محله‌ی ما',
  neighborhoodSubtitle: 'پیشرفت و یادداشت‌های هر اتاق به‌صورت خودکار ذخیره می‌شود.',
  neighborhoodMemoryJournal: 'دفتر خاطره‌ها',
  neighborhoodRoomsRestored: (done, total) =>
    `${formatNumber(done, 'fa')} از ${formatNumber(total, 'fa')} بازسازی‌شده`,
  roomStatusCurrent: 'اتاق فعال',
  roomStatusRestored: 'بازسازی شد',
  roomStatusInProgress: (percent) => `در حال بازسازی · ${percent}`,
  roomStatusNew: 'فضای جدید',
  roomActionContinue: 'ادامه‌ی بازسازی',
  roomActionStart: 'شروع اتاق',
  roomActionVisit: 'بازدید از اتاق',
  roomAutoSaveHint: 'پیشرفت هر اتاق به‌طور خودکار ذخیره می‌شود.',
  close: 'بستن',
  done: 'تأیید',
  keep: 'نگهداری',
  undo: 'بازگشت',
  redo: 'جلو',
  checklistTitle: 'چک‌لیست بازسازی',
  checklistShort: 'چک‌لیست',
  checklistTrash: 'جمع‌آوری زباله',
  checklistFixtures: 'تعمیرات چوبی',
  checklistBoxes: 'باز کردن جعبه‌ها',
  checklistCleaning: 'تی‌کشی کف',
  checklistPainting: 'رنگ‌آمیزی دیوار',
  checklistHighlightSpots: 'نمایش لکه‌های باقی‌مانده',
  checklistAllDone: 'همه‌جا تمیز و درخشان است!',
  settingsTitle: 'تنظیمات دفترچه',
  settingsLanguage: 'زبان بازی',
  settingsTextSize: 'اندازه‌ی متن',
  settingsTextNormal: '۱۰۰٪',
  settingsTextLarge: '۱۱۵٪',
  settingsTextXLarge: '۱۳۰٪',
  settingsAudio: 'صدا و حال‌وهوا',
  settingsMasterAudio: 'صدای کل',
  settingsMusic: 'موسیقی',
  settingsSfx: 'افکت صدا',
  settingsAmbience: 'صدای محیط',
  settingsQuality: 'کیفیت گرافیک',
  settingsQualityLow: 'کم',
  settingsQualityMed: 'متوسط',
  settingsQualityHigh: 'بالا',
  settingsHaptics: 'لرزش لمسی',
  settingsReducedMotion: 'کاهش حرکت',
  settingsPerfHud: 'نمایشگر FPS و کارایی',
  settingsRecenterCamera: 'بازنشانی دوربین',
  settingsReplayGuide: 'نمایش راهنمای مراحل',
  settingsResetRoom: 'شروع مجدد این اتاق',
  settingsOn: 'روشن',
  settingsOff: 'خاموش',
  settingsMuted: 'بی‌صدا',
  resetTitle: (roomName) => `شروع مجدد «${roomName}»؟`,
  resetBody: (roomName) =>
    `این کار «${roomName}» را به حالت غبارگرفته‌ی اولیه برمی‌گرداند. پیشرفت اتاق‌های دیگر دست‌نخورده می‌ماند.`,
  resetKeepProgress: 'حفظ پیشرفت',
  resetConfirm: 'ریست اتاق',
  catalogTabCatalog: 'کاتالوگ دکور',
  catalogTabTray: 'سینی وسایل',
  catalogCloseLabel: 'بستن کاتالوگ دکور',
  catalogCategoryAll: 'همه',
  catalogCategoryFurniture: 'مبلمان',
  catalogCategoryDecor: 'دکوری',
  catalogCategoryPlants: 'گیاهان',
  catalogCategoryLighting: 'نورپردازی',
  catalogCategoryWalls: 'دیوارکوب',
  catalogCategoryRugs: 'فرش',
  catalogTrayEmpty:
    'با ابزار دست هر وسیله‌ای را انتخاب کنید و «سینی» را بزنید تا اینجا نگهداری شود.',
  catalogMountFloor: 'کف',
  catalogMountTabletop: 'رومیزی',
  catalogMountWall: 'دیواری',
  decorDockLabel: 'دکور',
  toolsNavLabel: 'ابزارهای بازسازی',
  switchRoomLabel: 'باز کردن محله و اتاق‌ها',
  photoModeLabel: 'حالت عکاسی و کارت‌پستال',
  photoExit: 'خروج از عکس',
  photoSave: 'ذخیره کارت‌پستال',
  photoSaving: 'در حال ذخیره…',
  photoPostcardFrame: 'قاب پولاروید',
  photoStampFooter: 'بازسازی‌شده در اتاق دنج',
  photoStampBadge: 'بازسازی شد',
  moodGroupLabel: 'حال‌وهوای نور',
  moodCycleLabel: (moodName) => `نورپردازی: ${moodName}`,
  trashAllCleared: 'همه‌ی زباله‌ها جمع شد!',
  trashCounter: (done, total) => `کیسه‌ی زباله: ${done} از ${total}`,
  findRemainingStain: 'یافتن لکه‌ی باقی‌مانده',
  findUnpaintedSpot: 'یافتن نقطه‌ی رنگ‌نشده',
  paintSwatchesLabel: 'پالت رنگ دیوار',
  selectedInspect: 'بررسی',
  selectedRotate: 'چرخش',
  selectedStash: 'سینی',
  inspectHeroBadge: 'بررسی دقیق',
  inspectCloseupBadge: 'نمای نزدیک',
  inspectGestureHint: 'چرخش ۳۶۰ درجه · زوم با دو انگشت',
  inspectAutoSpin: 'چرخش خودکار',
  inspectSpinning: 'در حال چرخش',
  inspectBackToRoom: 'بازگشت به اتاق',
  inspectFallbackNote:
    'با یک انگشت بچرخانید و با دو انگشت برای دیدن جزئیات ساخت زوم کنید.',
  noteFoundBadge: 'یادداشت خاطره',
  noteTabLabel: (num) => `یادداشت ${num}`,
  notePrev: 'یادداشت قبلی',
  noteNext: 'یادداشت بعدی',
  noteJournalButton: (count) => `خواندن ${count} یادداشت کشف‌شده`,
  celebrationStamp: '۱۰۰٪ بازسازی شد',
  celebrationTitle: (roomName) => `«${roomName}» دوباره زنده شد!`,
  celebrationBody:
    'چوب گرم، نور آرام و گوشه‌ای که دوباره جان گرفته است. قبل و بعد را مقایسه کنید یا کارت‌پستال یادگاری بسازید.',
  celebrationBefore: 'قبل',
  celebrationAfter: 'بعد',
  celebrationSharePostcard: 'اشتراک کارت‌پستال',
  celebrationKeepDecorating: 'ادامه‌ی چیدمان',
  celebrationNextRoom: 'اتاق بعدی',
  celebrationToNeighborhood: 'محله‌ی ما',
  celebrationBeforeUnavailable: 'نمای زنده‌ی بازسازی‌شده',
  onboardingBadge: 'راهنمای قدم‌به‌قدم',
  onboardingDismiss: 'بستن راهنما',
  onboardingStepUnpack: 'با ابزار دست روی یک جعبه‌ی مقوایی بزنید تا وسایلش باز شود.',
  onboardingStepTrash: 'کیسه‌ی زباله را بردارید و روی زباله‌ها بکشید تا جمع شوند.',
  onboardingStepMop: 'تی را بردارید و روی لکه‌های کف بکشید تا تمیز شود.',
  onboardingStepPaint: 'غلتک و یک رنگ گرم انتخاب کنید و دیوارها را رنگ بزنید.',
  onboardingStepCrowbar: 'دیلم را انتخاب کنید و ۳ بار روی تخته‌های شل بزنید.',
  onboardingStepDecorate: 'کاتالوگ دکور را باز کنید یا با «بررسی» جزئیات اشیا را ببینید!',
  dismissTip: 'بستن نکته',
  dismissStorageWarning: 'بستن هشدار حافظه',
  toastPhotoShared: 'کارت‌پستال به اشتراک گذاشته شد!',
  toastPhotoDownloaded: 'کارت‌پستال ذخیره شد!',
  toastPhotoFailed: 'ذخیره‌ی کارت‌پستال فعلاً ممکن نیست.',
  toastPressBackAgain: 'برای خروج از اتاق دنج دوباره دکمه‌ی بازگشت را بزنید.',
  toastReturnedNeighborhood: 'بازگشت به دفترچه‌ی محله.',
};

const TOOL_LABELS: Readonly<Record<LocaleCode, Readonly<Record<ToolId, string>>>> = {
  en: {
    orbit: 'Orbit',
    hand: 'Hand',
    trash_bag: 'Trash',
    mop_sponge: 'Mop',
    paint_roller: 'Roller',
    crowbar: 'Crowbar',
  },
  fa: {
    orbit: 'دوربین',
    hand: 'دست',
    trash_bag: 'زباله',
    mop_sponge: 'تی',
    paint_roller: 'غلتک',
    crowbar: 'دیلم',
  },
};

const MOOD_LABELS: Readonly<
  Record<LocaleCode, Readonly<Record<LightingMood, string>>>
> = {
  en: {
    morning: 'Morning',
    golden_hour: 'Golden',
    rainy_night: 'Night',
  },
  fa: {
    morning: 'صبح',
    golden_hour: 'غروب',
    rainy_night: 'شب بارانی',
  },
};

const ROOM_FA_TRANSLATIONS: Readonly<
  Record<string, { readonly name: string; readonly subtitle: string }>
> = {
  room_01_attic_nook: {
    name: 'اتاق زیرشیروانی دنج',
    subtitle: 'گوشه‌ای آفتاب‌گیر و غبارگرفته زیر شیروانی که منتظر جان‌گرفتن است.',
  },
  room_02_sunroom_studio: {
    name: 'آتلیه گلخانه‌ای آفتاب‌گیر',
    subtitle: 'خلوتگاه چای عصرانه و نقاشی که آماده است دوباره شکوفا شود.',
  },
};

const CATALOG_FA_NAMES: Readonly<Record<string, string>> = {
  trash_paper_pile: 'روزنامه‌های مچاله',
  trash_soda_cans: 'قوطی‌های خالی نوشابه',
  trash_dust_bunny: 'گلوله‌ی گردوغبار',
  broken_window_planks: 'تخته‌های پنجره‌ی میخ‌کوب',
  broken_loose_floorboard: 'تخته‌کف ترک‌خورده',
  box_decor_small: 'جعبه‌ی کوچک یادگاری‌ها',
  box_books_medium: 'جعبه‌ی متوسط کتاب‌ها',
  desk_oak: 'میز تحریر بلوط گرم',
  armchair_mustard: 'صندلی راحتی خردلی',
  bookshelf_tall: 'قفسه‌ی کتاب چوبی بلند',
  rug_woven_warm: 'فرش دست‌بافت گرم',
  side_table_round: 'میز کنارمبلی گرد راش',
  lamp_desk_warm: 'چراغ مطالعه‌ی برنجی',
  plant_monstera: 'گیاه مانسترا در گلدان سفالی',
  plant_pothos_small: 'پوتوس آویز کوچک',
  vinyl_player_retro: 'گرامافون قدیمی وینیل',
  mug_ceramic: 'ماگ سرامیکی خال‌دار',
  books_stack: 'دسته‌ی کتاب‌های جلدسخت',
  frame_art_large: 'تابلوی نقاشی گیاه‌شناسی',
  frame_photo_small: 'قاب کارت‌پستال زیرشیروانی',
  sofa_boucle: 'مبل دونفره‌ی کرم بوکله',
  coffee_table_walnut: 'میز جلو‌مبلی چوب گردو',
  lamp_floor_arc: 'آباژور ایستاده‌ی کتان',
  teapot_ceramic_set: 'ست قوری و فنجان ماچا',
  candle_cluster_amber: 'مجموعه شمع موم عسل',
  cushion_floor_pouf: 'پوف بافتنی زمین',
  shelf_wall_oak: 'شلف دیواری چوب بلوط',
  cat_bed_cozy: 'سبد بافته‌شده‌ی گربه',
  easel_artist_wood: 'سه‌پایه‌ی نقاشی چوبی',
};

const SWATCH_FA_NAMES: Readonly<Record<string, string>> = {
  oat_cream: 'کرم جو',
  warm_sand: 'شن گرم',
  sage_mist: 'مه‌سبز مریم‌گلی',
  terracotta_blush: 'سرخابی سفالی',
  butter_linen: 'کتان کره‌ای',
  dusty_sky: 'آسمان صبح',
  lavender_fog: 'مه اسطوخودوس',
  olive_clay: 'خاک زیتونی',
};

const NOTE_FA_TRANSLATIONS: Readonly<
  Record<string, { readonly title: string; readonly body: string }>
> = {
  note_attic_welcome: {
    title: 'یادداشتی زیر نوارچسب جعبه',
    body: 'به گوشه‌ی دنج زیر شیروانی خوش آمدی. تخته‌های پنجره را باز کن، صفحه‌ی قدیمی وینیل را بچرخان و با حوصله این اتاق را دوباره شبیه خانه کن.',
  },
  note_attic_heirloom: {
    title: 'درمورد فرش دست‌بافت',
    body: 'مادربزرگ سی پاییز پیش همین فرش لاکی و سرمه‌ای را اینجا پهن کرد تا صبح‌های سرد زیرشیروانی همیشه زیر پا گرم بماند. گردوغبارش را جارو کن و بگذار آفتاب عصر روی ترنج وسطش بیفتد.',
  },
  note_sunroom_tea: {
    title: 'کارت‌پستال دفتر طراحی',
    body: 'یک قوری چای ماچای گرم دم کن، رنگ مریم‌گلی یا کتان برای دیوارها بردار و بگذار آفتاب عصر به سه‌پایه‌ی نقاشی برسد.',
  },
  note_sunroom_complete: {
    title: 'گشایش آتلیه',
    body: 'همه‌جا بوی چوب سدر، گچ تازه و برگ‌های باران‌خورده می‌دهد. این آتلیه‌ی آفتاب‌گیر حالا رسماً از آنِ توست.',
  },
};

const HERO_CRAFT_STORIES: Readonly<
  Record<LocaleCode, Readonly<Record<string, string>>>
> = {
  en: {
    desk_oak:
      'Warm honey-oak writing desk with rubbed front patina, subtle ink drop, and a postcard peeking from the ajar drawer.',
    armchair_mustard:
      'Contoured mustard slub-wool cushions, stitched seam piping, walnut legs with brass caps, and a folded knit throw.',
    lamp_desk_warm:
      'Articulated brushed antique brass arm, fluted vented shade, thumb-worn toggle switch, and braided terracotta cord.',
    plant_monstera:
      'Sculpted fenestrated Monstera leaves, weathered Tuscan clay pot with mineral salt rim, bamboo stake, and unfurling shoot.',
    vinyl_player_retro:
      'Mitered walnut plinth, chrome S-tonearm, smoked-acrylic dust cover, spinning 33⅓ RPM platter, and "ATTIC SUNSET" sleeve.',
    teapot_ceramic_set:
      'Hand-thrown speckled stoneware teapot and matching teacups resting on a warm oiled oak serving tray.',
    bookshelf_tall:
      'Heirloom chestnut-walnut bookcase on tapered legs with arched aprons, carved corbels, sunlit honey-oak beadboard back, sculpted stoneware songbird, framed meadow watercolor, walnut-brass hourglass, dipped bud vase, woven keepsake basket, and draped silk ribbons.',
    rug_woven_warm:
      'Heirloom hand-knotted Persian-inspired wool carpet in madder terracotta, midnight indigo, and antique gold—woven with a 16-scallop Toranj central medallion, twin spearhead finials, corner spandrels, a botanical ivory vine border, sunlit center patina, curled corner, linen atelier tag, and 40 knotted tassels.',
    side_table_round:
      'Turned golden satin-beech side table with beveled bullnose top, faint teacup ring patina, splayed legs with antique-brass ferrules, woven rattan lower shelf, celadon-cork coasters, and folded linen cloth.',
    frame_art_large:
      'Stepped mitered aged-oak gallery frame with antique-brass inner fillet, beveled cotton passepartout mat, exhibition plaque, braided hanging wire, and an original pressed-fern & wildflower botanical specimen plate.',
    frame_photo_small:
      'Rubbed honey-pine cottage frame holding a slightly tilted watercolor postcard of dusk attic rooftops, a glowing dormer window, and a chimney cat—taped onto oatmeal linen with angled masking tape.',
    plant_pothos_small:
      'Hand-thrown craquelure cream stoneware pot with dipped unglazed clay foot, birch plant marker stake, and variegated golden pothos heart-leaves cascading down three trailing vines.',
    mug_ceramic:
      'Wheel-thrown speckled stoneware mug with dipped terracotta lip, unglazed clay foot ring, thumb-dimpled ear handle, rich warm brew with crema ring, and a draped cotton teabag string & diamond paper tag.',
    books_stack:
      'Four organically staggered buckram clothbound hardcovers with raised spine hubs, gold-foil bands, striped deckle pages, an embossed sage journal cover, a draped crimson silk ribbon, tucked slip, and antique-brass clip.',
  },
  fa: {
    desk_oak:
      'میز تحریر بلوط عسلی با ساییدگی لطیف لبه‌ی جلو، لکه‌ی جوهر قدیمی و کارت‌پستالی که از کشوی نیمه‌باز بیرون زده است.',
    armchair_mustard:
      'کوسن‌های پشمی خردلی با دوخت برجسته، پایه‌های چوب گردو با کفشک برنجی و پتوی بافتنی تاشده روی دسته.',
    lamp_desk_warm:
      'بازوی مفصلی برنج کهنه، کلاهک شیاردار با دریچه‌ی تهویه، کلید اهرمی با اثر انگشت و سیم پارچه‌ای بافته‌ی سفالی.',
    plant_monstera:
      'برگ‌های پنجره‌ای مانسترا، گلدان سفالی توسکانی با رد شوره، قیم بامبو و جوانه‌ی تازه‌ای که در حال بازشدن است.',
    vinyl_player_retro:
      'بدنه‌ی فارسی‌بر چوب گردو، بازوی کرومی S‌شکل، درپوش دودی اکریلیک، صفحه‌ی گردان و جلد آلبوم «غروب زیرشیروانی».',
    teapot_ceramic_set:
      'قوری سرامیکی دست‌ساز لعاب‌دار و فنجان‌های ست روی سینی چوب بلوط روغن‌خورده.',
    bookshelf_tall:
      'کتابخانه‌ی گردوی کهنه با پایه‌های مخروطی، پیشانی هلالی، سرستون‌های تراش‌خورده، پشت‌بند تخته‌کوب بلوط عسلی، مجسمه‌ی پرنده‌ی سرامیکی، تابلوی آبرنگ دشت آفتابی، ساعت شنی برنجی، گلدان سرامیکی دو‌رنگ، سبد بافته‌شده و روبان‌های ابریشمی.',
    rug_woven_warm:
      'فرش دست‌بافت پشمی اصیل با طرح ترنج و لچک به رنگ‌های لاکی، سرمه‌ای، طلایی کهنه و کرم عاجی؛ دارای ترنج شانزده‌پر مرکزی، سرترنج‌های دوطرفه، حاشیه‌ی اسلیمی گل‌دار، رد لطیف آفتاب‌خوردگی، گوشه‌ی کمی برگشته، برچسب کتانی و ۴۰ ریشه‌ی گره‌دار دست‌ساز.',
    side_table_round:
      'میز عسلی گرد چوب راش طلایی با لبه‌ی پخ‌دار، رد لطیف فنجان چای، پایه‌های مخروطی با کفشک برنجی، طبقه‌ی حصیری بافته‌شده، زیرلیوانی‌های سرامیکی سلادون و دستمال کتانی تاشده.',
    frame_art_large:
      'قاب گالری فارسی‌بر بلوط کهنه با نوار داخلی برنج آنتیک، پاسپارتوی پنبه‌ای پخ‌دار، پلاک برنجی نمایشگاهی، سیم آویز بافته‌شده و تابلوی گیاه‌شناسی سرخس و گل‌های وحشی پرس‌شده.',
    frame_photo_small:
      'قاب چوب کاج عسلی با کارت‌پستال آبرنگی کمی کج از بام‌های غروب زیرشیروانی، پنجره‌ی نورانی و گربه‌ی روی دودکش؛ چسبیده روی کتان جو با دو تکه چسب کاغذی مورب.',
    plant_pothos_small:
      'گلدان سرامیکی ترک‌دار دست‌ساز کرم با پایه‌ی سفالی بدون لعاب، نشانگر چوبی دست‌نویس و پوتوس ابلق طلایی با برگ‌های قلبی و سه شاخه‌ی آویز پرپشت.',
    mug_ceramic:
      'ماگ سرامیکی دست‌ساز خال‌دار با لبه‌ی لعاب سفالی، پایه‌ی خام رسی، دسته‌ی ارگونومیک با فرورفتگی شست، چای داغ خوش‌عطر و نخ و اتیکت کاغذی کیسه‌چای آویزان روی لبه.',
    books_stack:
      'چهار کتاب جلدسخت پارچه‌ای با چیدمان طبیعی، عطف‌های برجسته با نوار طلاکوب، لبه‌ی ورقه‌های خط‌دار، جلد سبز مریم‌گلی طلاکوب‌شده، روبان ابریشمی زرشکی، یادداشت کوچک و گیره برنجی.',
  },
};

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'] as const;

export function getUiCopy(locale: LocaleCode): UiCopy {
  return locale === 'fa' ? FA_COPY : EN_COPY;
}

export function isRtlLocale(locale: LocaleCode): boolean {
  return locale === 'fa';
}

export function formatNumber(value: number | string, locale: LocaleCode): string {
  const raw = String(value);
  if (locale !== 'fa') {
    return raw;
  }
  return raw.replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

export function formatPercent(value: number, locale: LocaleCode): string {
  const rounded = Math.round(value);
  return locale === 'fa'
    ? `${formatNumber(rounded, 'fa')}٪`
    : `${rounded}%`;
}

export function getToolLabel(tool: ToolId, locale: LocaleCode): string {
  return TOOL_LABELS[locale][tool];
}

export function getMoodLabel(mood: LightingMood, locale: LocaleCode): string {
  return MOOD_LABELS[locale][mood];
}

export function getLocalizedRoomName(
  room: Pick<RoomDefinition, 'id' | 'name'>,
  locale: LocaleCode,
): string {
  if (locale === 'fa') {
    return ROOM_FA_TRANSLATIONS[room.id]?.name ?? room.name;
  }
  return room.name;
}

export function getLocalizedRoomSubtitle(
  room: Pick<RoomDefinition, 'id' | 'subtitle'>,
  locale: LocaleCode,
): string {
  if (locale === 'fa') {
    return ROOM_FA_TRANSLATIONS[room.id]?.subtitle ?? room.subtitle;
  }
  return room.subtitle;
}

export function getLocalizedItemName(
  item: Pick<CatalogItem, 'id' | 'name'>,
  locale: LocaleCode,
): string {
  if (locale === 'fa') {
    return CATALOG_FA_NAMES[item.id] ?? item.name;
  }
  return item.name;
}

export function getLocalizedSwatchName(
  swatch: Pick<PaintSwatch, 'id' | 'name'>,
  locale: LocaleCode,
): string {
  if (locale === 'fa') {
    return SWATCH_FA_NAMES[swatch.id] ?? swatch.name;
  }
  return swatch.name;
}

export function getLocalizedNote(
  note: SecretNote,
  locale: LocaleCode,
): { readonly title: string; readonly body: string } {
  if (locale === 'fa') {
    const tr = NOTE_FA_TRANSLATIONS[note.id];
    if (tr) {
      return tr;
    }
  }
  return { title: note.title, body: note.body };
}

export function getLocalizedHeroStory(
  itemId: string,
  locale: LocaleCode,
): string {
  return (
    HERO_CRAFT_STORIES[locale][itemId] ??
    getUiCopy(locale).inspectFallbackNote
  );
}

export function getMountLabel(mountType: MountType, locale: LocaleCode): string {
  const copy = getUiCopy(locale);
  switch (mountType) {
    case 'floor':
      return copy.catalogMountFloor;
    case 'surface_top':
      return copy.catalogMountTabletop;
    case 'wall_north':
    case 'wall_west':
    case 'wall_east':
    case 'wall_south':
      return copy.catalogMountWall;
  }
}

export function getQualityLabel(tier: QualityTier, locale: LocaleCode): string {
  const copy = getUiCopy(locale);
  switch (tier) {
    case 'low':
      return copy.settingsQualityLow;
    case 'medium':
      return copy.settingsQualityMed;
    case 'high':
      return copy.settingsQualityHigh;
  }
}

export function getTextScaleLabel(scale: TextScale, locale: LocaleCode): string {
  const copy = getUiCopy(locale);
  switch (scale) {
    case 'normal':
      return copy.settingsTextNormal;
    case 'large':
      return copy.settingsTextLarge;
    case 'xlarge':
      return copy.settingsTextXLarge;
  }
}

const THUMBNAIL_CATALOG_IDS: ReadonlySet<string> = new Set([
  'desk_oak',
  'armchair_mustard',
  'lamp_desk_warm',
  'plant_monstera',
  'vinyl_player_retro',
  'teapot_ceramic_set',
  'bookshelf_tall',
  'rug_woven_warm',
  'side_table_round',
  'plant_pothos_small',
  'mug_ceramic',
  'books_stack',
  'frame_art_large',
  'frame_photo_small',
  'sofa_boucle',
  'coffee_table_walnut',
  'lamp_floor_arc',
  'candle_cluster_amber',
  'cushion_floor_pouf',
  'shelf_wall_oak',
  'cat_bed_cozy',
  'easel_artist_wood',
]);

export function getCatalogThumbnailUrl(catalogItemId: string): string | null {
  return THUMBNAIL_CATALOG_IDS.has(catalogItemId)
    ? `./textures/thumbnails/${catalogItemId}.webp`
    : null;
}

export function getRoomPreviewUrl(roomId: string): string {
  return `./textures/rooms/${roomId}.webp`;
}
