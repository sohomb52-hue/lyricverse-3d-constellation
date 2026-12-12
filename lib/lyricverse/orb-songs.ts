/**
 * Curated catalog of 96 verified YouTube music video IDs mapped to the 12x8
 * texture atlas of the landing 3D orb, spotlighting The Weeknd, The Neighbourhood,
 * Lana Del Rey, and matching alt-pop, indie, R&B, and electronic artists.
 * Every entry resolves to a native 16:9 `mqdefault.jpg` via `/api/orb-thumbnails/[id]`.
 */
export interface OrbTrackEntry {
  id: string
  label: string
}

export const ORB_CATALOG: readonly OrbTrackEntry[] = [
  // Row 1
  { id: '4NRXx6U8ABQ', label: 'The Weeknd · Blinding Lights' },
  { id: 'GCdwKhTtNNw', label: 'The Neighbourhood · Sweater Weather' },
  { id: 'TdrL3QxjyVw', label: 'Lana Del Rey · Summertime Sadness' },
  { id: 'bpOSxM0rNPM', label: 'Arctic Monkeys · Do I Wanna Know?' },
  { id: '34Na4j8AVgA', label: 'The Weeknd · Starboy' },
  { id: '_lMlsPQJs6U', label: 'The Neighbourhood · Daddy Issues' },
  { id: 'o_1aF54DO60', label: 'Lana Del Rey · Young and Beautiful' },
  { id: '3XqqkrJENB4', label: 'Cigarettes After Sex · Cry' },
  { id: 'XXYlFuWEuKI', label: 'The Weeknd · Save Your Tears' },
  { id: '6o9Cy7Zv7aY', label: 'The Neighbourhood · Afraid' },
  { id: 'Bag1gUxuU0g', label: 'Lana Del Rey · Born To Die' },
  { id: 'sBzrzS1Ag_g', label: 'Tame Impala · The Less I Know The Better' },

  // Row 2
  { id: 'yzTuBuRdAyA', label: 'The Weeknd · The Hills' },
  { id: 'd-7-Qsq3mlY', label: 'The Neighbourhood · Softcore' },
  { id: 'cE6wxDqdOV0', label: 'Lana Del Rey · Video Games' },
  { id: 'K3Qzzggn--s', label: 'Joji · SLOW DANCING IN THE DARK' },
  { id: 'QLCpqdqeoII', label: 'The Weeknd · Die For You' },
  { id: 'ucQng6np7Q0', label: 'The Neighbourhood · Reflections' },
  { id: 'JRWox-i6aAk', label: 'Lana Del Rey · Blue Jeans' },
  { id: 'DyDfgMOUjCI', label: 'Billie Eilish · bad guy' },
  { id: 'KEI4qSrkPAs', label: "The Weeknd · Can't Feel My Face" },
  { id: 'CzBxPH2kY8E', label: 'The Neighbourhood · R.I.P. 2 My Youth' },
  { id: 'oKxuiw3iMBE', label: 'Lana Del Rey · West Coast' },
  { id: 'mRD0-GxqHVo', label: 'Glass Animals · Heat Waves' },

  // Row 3
  { id: 'dqRZDebPIGs', label: 'The Weeknd · In Your Eyes' },
  { id: '4n-AbC6GK1Y', label: 'The Neighbourhood · Scary Love' },
  { id: 'qolmz4FlnZ0', label: "Lana Del Rey · Doin' Time" },
  { id: '6366dxFf-Os', label: "Arctic Monkeys · Why'd You Only Call Me..." },
  { id: 'qFLhGq0060w', label: 'The Weeknd · I Feel It Coming' },
  { id: 'lqSgsq4Bn2c', label: 'The Neighbourhood · Daddy Issues (Alt)' },
  { id: 'Py_-3di1yx0', label: 'Lana Del Rey · Ride' },
  { id: 'L4sbDxR22z4', label: 'Cigarettes After Sex · K.' },
  { id: 'M4ZoCHID9GI', label: 'The Weeknd · Call Out My Name' },
  { id: 'UBUXDUtZZnI', label: 'The Neighbourhood · Sweater Weather (Alt)' },
  { id: 'eP4eqhWc7sI', label: 'Lana Del Rey · Lust For Life' },
  { id: 'pFptt7Cargc', label: 'Tame Impala · Let It Happen' },

  // Row 4
  { id: 'waU75jdUnYw', label: 'The Weeknd · Earned It' },
  { id: 'V8HbtTclfvk', label: 'The Neighbourhood · R.I.P. 2 My Youth (Alt)' },
  { id: '6LsFq-Y5MTM', label: 'Lana Del Rey · National Anthem' },
  { id: 'FvOpPeKSf_4', label: 'Joji · Glimpse of Us' },
  { id: 'JPIhUaONiLU', label: 'The Weeknd · Often' },
  { id: 'T5xcnjAG8pE', label: 'Lana Del Rey · Brooklyn Baby' },
  { id: 'V9PVRfjEBTI', label: 'Billie Eilish · BIRDS OF A FEATHER' },
  { id: '2yqYAsUpdSc', label: 'The Weeknd · Out of Time' },
  { id: '1OEron4rXfk', label: 'Lana Del Rey · Summer Wine' },
  { id: 'VQH8ZTgna3Q', label: 'Arctic Monkeys · R U Mine?' },
  { id: 'i4ZuseKFBF0', label: 'The Weeknd · Is There Someone Else?' },
  { id: 'vTzVyELoinM', label: 'Lana Del Rey · High By The Beach' },

  // Row 5
  { id: 'v5PZw1Wr-l0', label: 'The Weeknd · After Hours' },
  { id: 'SoU3EMy4OGg', label: 'Lana Del Rey · Shades Of Cool' },
  { id: 'R2LQdh42neg', label: "Cigarettes After Sex · Nothing's Gonna Hurt You" },
  { id: 'rhTl_OyehF8', label: 'The Weeknd · Take My Breath' },
  { id: 'hOdsaiJ5xMs', label: 'Lana Del Rey · Ultraviolence' },
  { id: 'nyuo9-OjNNg', label: 'Arctic Monkeys · I Wanna Be Yours' },
  { id: 'VafTMsrnSTU', label: 'The Weeknd · Sacrifice' },
  { id: '7n22i6tIGqE', label: 'Lana Del Rey · Mariners Apartment Complex' },
  { id: 'pbMwTqkKSps', label: "Billie Eilish · when the party's over" },
  { id: 'ArFsdjkmsS8', label: 'The Weeknd · Heartless' },
  { id: '3-NTv0CdFCk', label: 'Lana Del Rey · Love' },
  { id: 'qU9mHegkTc4', label: 'Arctic Monkeys · 505' },

  // Row 6
  { id: 'fHI8X4OXluQ', label: 'The Weeknd · Blinding Lights (Audio)' },
  { id: 'mTLQhPFx2nM', label: 'The Weeknd · Die For You (Alt)' },
  { id: '5GJWxDKyk3A', label: 'Billie Eilish · Happier Than Ever' },
  { id: 'a5uQMwRMHcs', label: 'Daft Punk · Instant Crush' },
  { id: '5NV6Rdv1a3I', label: 'Daft Punk · Get Lucky' },
  { id: 'FGBhQbmPwH8', label: 'Daft Punk · One More Time' },
  { id: 'KtlgYxa6BMU', label: 'Lord Huron · The Night We Met' },
  { id: 'V2G8ESoDXm8', label: 'SZA · Saturn' },
  { id: 'UceaB4D0jpo', label: 'Post Malone · rockstar' },
  { id: 'wXhTHyIgQ_U', label: 'Post Malone · Circles' },
  { id: 'ApXoWvfEYVU', label: 'Post Malone, Swae Lee · Sunflower' },
  { id: 'SC4xMk98Pdc', label: 'Post Malone · Congratulations' },

  // Row 7
  { id: 'MYSVMgRr6pw', label: 'Hozier · Take Me To Church' },
  { id: 'nlcIKh6sBtc', label: 'Lorde · Royals' },
  { id: 'f2JuxM-snGc', label: 'Lorde · Team' },
  { id: 'qN4ooNx77u0', label: 'Harry Styles · Sign of the Times' },
  { id: 'H5v3kku4y6Q', label: 'Harry Styles · As It Was' },
  { id: '1G4isv_Fylg', label: 'Coldplay · Paradise' },
  { id: 'dvgZkm1xWPE', label: 'Coldplay · Viva La Vida' },
  { id: 'RB-RcX5DS5A', label: 'Coldplay · The Scientist' },
  { id: 'k4V3Mo61fJM', label: 'Coldplay · Fix You' },
  { id: 'YykjpeuMNEk', label: 'Coldplay · Hymn For The Weekend' },
  { id: 'YQHsXMglC9A', label: 'Adele · Hello' },
  { id: 'DeumyOzKqgI', label: 'Adele · Skyfall' },

  // Row 8
  { id: 'hLQl3WQQoQ0', label: 'Adele · Someone Like You' },
  { id: 'rYEDA3JcQqw', label: 'Adele · Rolling in the Deep' },
  { id: 'XFkzRNyygfk', label: 'Radiohead · Creep' },
  { id: 'u7K72X4eo_s', label: 'Massive Attack · Teardrop' },
  { id: 'cWGE9Gi0bB0', label: 'Pink Floyd · Shine On You Crazy Diamond' },
  { id: 'hTWKbfoikeg', label: 'Nirvana · Smells Like Teen Spirit' },
  { id: 'vabnZ9-ex7o', label: 'Nirvana · Come As You Are' },
  { id: 'kXYiU_JCYtU', label: 'Linkin Park · Numb' },
  { id: 'eVTXPUF4Oz4', label: 'Linkin Park · In The End' },
  { id: '5anLPw0Efmo', label: 'Evanescence · My Immortal' },
  { id: 'kOCkne-Bku4', label: 'Lauv · Paris in the Rain' },
  { id: 'F90Cw4l-8NY', label: 'Bastille · Pompeii' },
] as const

export const ORB_YOUTUBE_IDS: readonly string[] = ORB_CATALOG.map((item) => item.id)

export const ORB_TRACK_LABELS: readonly string[] = ORB_CATALOG.map((item) => item.label)

export const ORB_THUMBNAIL_URLS: readonly string[] = ORB_YOUTUBE_IDS.map(
  (id) => `/api/orb-thumbnails/${id}`,
)
