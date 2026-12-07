import { relations } from 'drizzle-orm'
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'

export interface DbEffectSettings {
  nebula: boolean
  shootingStars: boolean
  supernova: boolean
  aurora: boolean
  gravity: boolean
  floatingObjects: boolean
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
})

export const savedTracks = pgTable('saved_tracks', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  youtubeUrl: text('youtube_url').notNull(),
  videoId: text('video_id').notNull(),
  lrcContent: text('lrc_content').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
})

export const userPreferences = pgTable('user_preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  mode: text('mode').notNull().default('sequential'),
  theme: text('theme').notNull().default('deep-space'),
  quality: text('quality').notNull().default('auto'),
  lyricsVisible: boolean('lyrics_visible').notNull().default(true),
  effects: jsonb('effects').$type<DbEffectSettings>().notNull(),
  volume: real('volume').notNull().default(0.9),
  cameraIntensity: real('camera_intensity').notNull().default(1),
  animationIntensity: real('animation_intensity').notNull().default(1),
  updatedAt: timestamp('updated_at').defaultNow(),
})

export const usersRelations = relations(users, ({ many, one }) => ({
  savedTracks: many(savedTracks),
  preferences: one(userPreferences),
}))

export const savedTracksRelations = relations(savedTracks, ({ one }) => ({
  owner: one(users, {
    fields: [savedTracks.userId],
    references: [users.id],
  }),
}))

export const userPreferencesRelations = relations(userPreferences, ({ one }) => ({
  owner: one(users, {
    fields: [userPreferences.userId],
    references: [users.id],
  }),
}))
