import { invoke } from "@tauri-apps/api/core";
import * as SQLite from "@/platform/sqlite";
import { getTopFolderUnderContentRoot, sortFolderLabels } from "./contentFolder";
import { logger } from "./logger";

class DatabaseError extends Error {
  code: string;
  details?: Record<string, unknown>;
  
  constructor(message: string, code: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'DatabaseError';
    this.code = code;
    this.details = details;
    
    // Maintain proper prototype chain
    Object.setPrototypeOf(this, DatabaseError.prototype);
  }
}


const DATABASE_NAME = "app_database.db";
const DATABASE_VERSION = "1.0";

type DatabaseInitializationResult = {
  isNew: boolean;
};

export interface UserData {
  id?: number;
  name: string;
  username: string;
  password: string;
  role: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ActivationData {
  id?: number;
  activationCode: string;
  deviceId: string;
  activatedAt: string;
  expiresAt?: string;
  isActive: boolean;
  institutionName?: string;
  institution_name?: string;
  headOfInstitution?: string;
  head_of_institution?: string;
  contact_no?: string;
  contactNo?: string;
  serial_key?: string;
  serialKey?: string;
  activation_code?: string;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PartnerDetails {
  id: number;
  username: string;
  partnerName: string;
  phoneNo?: string;
  cin?: string;
  gst?: string;
  address?: string;
  validityYears?: number;
  logoUrl: string;
}

export interface CatalogItem {
  id: number;
  name: string;
}

export interface CatalogData {
  syllabi: CatalogItem[];
  languages: CatalogItem[];
  classes: CatalogItem[];
}

export interface ContentPath {
  id: number;
  path: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ProgressContentType = "video" | "pdf" | "quiz" | "image" | "other";

export interface ContentProgressInput {
  userId: number;
  contentUri: string;
  contentName: string;
  contentType: ProgressContentType;
  progressPercent?: number;
  lastPosition?: number;
  totalUnits?: number;
  isCompleted?: boolean;
  /** Foreground time spent in this item, added to its total. */
  addSeconds?: number;
}

export interface DailyProgressInput {
  userId: number;
  minutesWatched?: number;
  minutesRead?: number;
  quizQuestionsAnswered?: number;
  completedItems?: number;
  sessions?: number;
}

export interface RecentActivityInput {
  userId: number;
  contentUri: string;
  contentName: string;
  contentType: ProgressContentType;
  eventType: string;
  eventValue?: number;
}

export interface ContinueLearningItem {
  contentUri: string;
  contentName: string;
  contentType: ProgressContentType;
  progressPercent: number;
  lastPosition: number;
  totalUnits: number;
  isCompleted: boolean;
  lastOpenedAt: string;
  lastUpdatedAt: string;
}

export interface ProgressBreakdown {
  contentType: ProgressContentType;
  itemCount: number;
  completedCount: number;
  averageProgress: number;
}

export interface ClassProgressBreakdown {
  className: string;
  itemCount: number;
  completedCount: number;
  averageProgress: number;
  /** Time actually spent with the folder's items open. */
  minutesSpent: number;
  lastUpdatedAt: string;
}

export interface ClassContentTypeBreakdown {
  className: string;
  contentType: ProgressContentType;
  itemCount: number;
  completedCount: number;
  averageProgress: number;
}

export interface RecentActivityItem {
  contentUri: string;
  contentName: string;
  contentType: ProgressContentType;
  eventType: string;
  eventValue: number;
  createdAt: string;
  progressPercent: number;
  isCompleted: boolean;
}

export interface ProgressSummary {
  totalMinutes7d: number;
  completedItems7d: number;
  sessions7d: number;
  streakDays: number;
}

export interface ProgressDashboardData {
  summary: ProgressSummary;
  continueLearning: ContinueLearningItem[];
  breakdown: ProgressBreakdown[];
  classBreakdown: ClassProgressBreakdown[];
  classContentTypeBreakdown: ClassContentTypeBreakdown[];
  recentActivity: RecentActivityItem[];
  /** Library root used to derive top-level folder labels (same as Explore content path). */
  contentLibraryRoot: string | null;
}

let db: SQLite.SQLiteDatabase | null = null;

/**
 * Deletes the local SQLite database file
 * @returns Promise<boolean> - true if deletion was successful, false otherwise
 */
export const deleteDatabase = async (): Promise<boolean> => {
  try {
    if (db) {
      await db.closeAsync();
      db = null;
    }

    return await invoke<boolean>("db_delete");
  } catch (error) {
    console.error("Error deleting database:", error);
    return false;
  }
};

// Concurrent callers (app start fires several queries at once) must share one open. Opening
// twice orphans a connection; when it is garbage-collected it breaks the other one, every
// query then fails as "stale", and the activation check reads false.
let dbOpening: Promise<SQLite.SQLiteDatabase> | null = null;

export const getDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (db) return db;
  if (!dbOpening) {
    dbOpening = (async () => {
      logger.debug('Opening database connection');
      try {
        const connection = await SQLite.openDatabaseAsync(DATABASE_NAME);
        await connection.execAsync("PRAGMA journal_mode = WAL");
        await connection.execAsync("PRAGMA foreign_keys = ON");
        db = connection;
        logger.info('Database connection established successfully');
        return connection;
      } catch (error) {
        logger.error('Failed to open database connection', { error });
        throw new DatabaseError('Failed to open database', 'DB_CONNECTION_ERROR', { error });
      } finally {
        dbOpening = null;
      }
    })();
  }
  return dbOpening;
};

/**
 * Uses exclusive transactions so work isn’t interleaved with other async SQL.
 */
// Each exclusive transaction opens its own connection, so two at once (e.g. a PDF and the
// video beside it both saving progress) fail with "database is locked". Run them one at a time.
// ponytail: global queue; per-table locking if write throughput ever matters.
let txQueue: Promise<void> = Promise.resolve();

export const withTransaction = async <T>(
  callback: (db: SQLite.SQLiteDatabase) => Promise<T>,
  operationName: string = 'unnamed_operation'
): Promise<T> => {
  const execute = async (): Promise<T> => {
    const database = await getDatabase();
    let result: T;
    await database.withExclusiveTransactionAsync(async (txn) => {
      result = await callback(txn);
    });
    return result!;
  };

  // Wait for any transaction already running (see txQueue).
  const turn = txQueue;
  let release!: () => void;
  txQueue = new Promise<void>((resolve) => { release = resolve; });
  await turn;

  logger.debug(`Starting transaction: ${operationName}`);
  const startTime = Date.now();

  try {
    const result = await execute();
    logger.debug(`Transaction completed: ${operationName}`, { durationMs: Date.now() - startTime });
    return result;
  } catch (firstError) {
    if (isStaleConnectionError(firstError)) {
      logger.warn(`Stale DB connection in transaction: ${operationName}, reconnecting`);
      db = null;
      try {
        const result = await execute();
        logger.debug(`Transaction completed after reconnect: ${operationName}`);
        return result;
      } catch (retryError) {
        logger.error(`Transaction failed after reconnect: ${operationName}`, {
          error: retryError instanceof Error ? retryError.message : String(retryError),
          durationMs: Date.now() - startTime,
        });
        throw retryError;
      }
    }
    logger.error(`Transaction failed: ${operationName}`, {
      error: firstError instanceof Error ? firstError.message : String(firstError),
      durationMs: Date.now() - startTime,
    });
    throw firstError;
  } finally {
    release();
  }
};

const isStaleConnectionError = (error: unknown): boolean => {
  const msg = String(error);
  return msg.includes('NativeDatabase') || msg.includes('SharedObject') || msg.includes('prepareAsync');
};

const getFirst = async <T>(
  sql: string,
  ...params: any[]
): Promise<T | null> => {
  const execute = async (): Promise<T | null> => {
    const database = await getDatabase();
    const result = await database.getFirstAsync<T>(sql, ...params);
    logger.debug('Executed getFirst query', { query: sql, params, hasResult: !!result });
    return result;
  };

  try {
    return await execute();
  } catch (firstError) {
    if (isStaleConnectionError(firstError)) {
      logger.warn('Stale DB connection in getFirst, reconnecting', { query: sql });
      db = null;
      try {
        return await execute();
      } catch (retryError) {
        logger.error('Error in getFirst after reconnect', {
          query: sql,
          error: retryError instanceof Error ? retryError.message : String(retryError),
        });
        return null;
      }
    }
    logger.error('Error in getFirst', {
      query: sql,
      params,
      error: firstError instanceof Error ? firstError.message : String(firstError),
    });
    return null;
  }
};

/**
 * Schema DDL runs in autocommit mode (no explicit transaction). Wrapping init in
 * withTransactionAsync caused native "cannot rollback - no transaction is active"
 * when errors during BEGIN/COMMIT interleaved with other work. CREATE TABLE IF NOT EXISTS is idempotent.
 */
const initializeDatabase = async (): Promise<boolean> => {
  const conn = await getDatabase();
  try {
      // Create settings table
      await conn.execAsync(`
        CREATE TABLE IF NOT EXISTS settings (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          key TEXT UNIQUE NOT NULL,
          value TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Create activation table
      await conn.execAsync(`
        CREATE TABLE IF NOT EXISTS activation (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          institution_name TEXT NOT NULL,
          head_of_institution TEXT NOT NULL,
          contact_no TEXT NOT NULL,
          serial_key TEXT NOT NULL UNIQUE,
          activation_code TEXT NOT NULL UNIQUE,
          device_id TEXT,
          is_active BOOLEAN DEFAULT 1,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Create partner details table
      await conn.execAsync(`
        CREATE TABLE IF NOT EXISTS partner_details (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          partner_id INTEGER NOT NULL,
          username TEXT,
          partner_name TEXT NOT NULL,
          phone_no TEXT,
          cin TEXT,
          gst TEXT,
          address TEXT,
          validity_years INTEGER,
          logo_url TEXT,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Create users table
      await conn.execAsync(`
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          username TEXT NOT NULL UNIQUE,
          password TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'Admin',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Create content paths table
      await conn.execAsync(`
        CREATE TABLE IF NOT EXISTS content_paths (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          path TEXT NOT NULL,
          name TEXT NOT NULL,
          is_active BOOLEAN NOT NULL DEFAULT 1,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);

      await conn.execAsync(`
        CREATE TABLE IF NOT EXISTS user_content_progress (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          content_uri TEXT NOT NULL,
          content_name TEXT NOT NULL,
          content_type TEXT NOT NULL,
          last_position REAL DEFAULT 0,
          total_units REAL DEFAULT 0,
          progress_percent REAL DEFAULT 0,
          is_completed INTEGER DEFAULT 0,
          last_opened_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          last_updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          completed_at TIMESTAMP,
          UNIQUE(user_id, content_uri),
          FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
        )
      `);

      // Added after release: real time spent per item (the folder breakdown used to estimate it).
      const progressColumns = await conn.getAllAsync<{ name: string }>("PRAGMA table_info(user_content_progress)");
      if (!progressColumns.some((c) => c.name === "time_spent_seconds")) {
        await conn.execAsync("ALTER TABLE user_content_progress ADD COLUMN time_spent_seconds REAL DEFAULT 0");
      }

      await conn.execAsync(`
        CREATE TABLE IF NOT EXISTS user_daily_progress (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          date_key TEXT NOT NULL,
          minutes_watched REAL DEFAULT 0,
          minutes_read REAL DEFAULT 0,
          quiz_questions_answered INTEGER DEFAULT 0,
          completed_items INTEGER DEFAULT 0,
          sessions INTEGER DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(user_id, date_key),
          FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
        )
      `);

      await conn.execAsync(`
        CREATE TABLE IF NOT EXISTS user_recent_activity (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          content_uri TEXT NOT NULL,
          content_name TEXT NOT NULL,
          content_type TEXT NOT NULL,
          event_type TEXT NOT NULL,
          event_value REAL DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
        )
      `);

      await conn.execAsync(`
        CREATE TABLE IF NOT EXISTS catalog_syllabi (
          id INTEGER PRIMARY KEY,
          name TEXT NOT NULL UNIQUE
        )
      `);

      await conn.execAsync(`
        CREATE TABLE IF NOT EXISTS catalog_languages (
          id INTEGER PRIMARY KEY,
          name TEXT NOT NULL UNIQUE
        )
      `);

      await conn.execAsync(`
        CREATE TABLE IF NOT EXISTS catalog_classes (
          id INTEGER PRIMARY KEY,
          name TEXT NOT NULL UNIQUE
        )
      `);

      await conn.execAsync(`
        CREATE TABLE IF NOT EXISTS feature_flags (
          feature_key TEXT PRIMARY KEY
        )
      `);

      await conn.execAsync(`
        CREATE INDEX IF NOT EXISTS idx_user_content_progress_user_updated
        ON user_content_progress(user_id, last_updated_at DESC)
      `);
      await conn.execAsync(`
        CREATE INDEX IF NOT EXISTS idx_user_daily_progress_user_date
        ON user_daily_progress(user_id, date_key DESC)
      `);
      await conn.execAsync(`
        CREATE INDEX IF NOT EXISTS idx_user_recent_activity_user_created
        ON user_recent_activity(user_id, created_at DESC)
      `);

      // Insert initial settings
      await conn.runAsync(
        "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
        "database_version",
        DATABASE_VERSION
      );

      console.log("Database initialized successfully");
      return true;
  } catch (error) {
    console.error("Error initializing database:", error);
    throw error;
  }
};

export const saveActivationData = async (
  data: ActivationData
): Promise<boolean> => {
  logger.info('Saving activation data', { 
    activationCode: data.activationCode,
    deviceId: data.deviceId,
    institutionName: data.institutionName
  });
  
  return withTransaction(async (db) => {
    try {
      // First, check if there's existing activation data
      const existingData = await db.getFirstAsync<{ id: number }>(
        "SELECT id FROM activation LIMIT 1"
      );
      logger.debug('Existing activation data check', { exists: !!existingData });

      // Ensure all required fields have values
      const activationData = {
        institutionName: data.institutionName || "",
        headOfInstitution: data.headOfInstitution || "",
        contactNo: data.contactNo || "",
        serialKey: data.serialKey || "",
        activationCode: data.activationCode,
        deviceId: data.deviceId || "",
        isActive: data.isActive !== undefined ? data.isActive : true,
      };
      logger.debug('Processed activation data:', activationData);

      if (existingData) {
        // Update existing activation
        await db.runAsync(
          `UPDATE activation 
           SET institution_name = ?, 
               head_of_institution = ?, 
               contact_no = ?, 
               serial_key = ?, 
               activation_code = ?, 
               device_id = ?, 
               is_active = ?,
               updated_at = CURRENT_TIMESTAMP 
           WHERE id = ?`,
          [
            activationData.institutionName,
            activationData.headOfInstitution,
            activationData.contactNo,
            activationData.serialKey,
            activationData.activationCode,
            activationData.deviceId,
            activationData.isActive ? 1 : 0,
            existingData.id,
          ]
        );
      } else {
        // Insert new activation
        const result = await db.runAsync(
          `INSERT INTO activation 
           (institution_name, head_of_institution, contact_no, serial_key, activation_code, device_id, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            activationData.institutionName,
            activationData.headOfInstitution,
            activationData.contactNo,
            activationData.serialKey,
            activationData.activationCode,
            activationData.deviceId,
            activationData.isActive ? 1 : 0,
          ]
        );

        // Verify the insert was successful
        if (!result.lastInsertRowId) {
          throw new Error("Failed to insert activation data");
        }
      }

      // Update the is_activated setting
      await db.runAsync(
        "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
        ["is_activated", data.isActive ? "true" : "false"]
      );

      logger.info('Activation data saved successfully');
      return true;
    } catch (err) {
      const error = err as Error;
      logger.error('Error saving activation data', { 
        error: error.message, 
        data: JSON.stringify(data, null, 2) 
      });
      return false;
    }
  });
};

export const savePartnerDetails = async (
  data: PartnerDetails | null
): Promise<boolean> => {
  return withTransaction(async (db) => {
    try {
      if (!data) {
        await db.runAsync("DELETE FROM partner_details");
        return true;
      }

      const existing = await db.getFirstAsync<{ id: number }>(
        "SELECT id FROM partner_details LIMIT 1"
      );

      const values = [
        data.id,
        data.username || "",
        data.partnerName,
        data.phoneNo || "",
        data.cin || "",
        data.gst || "",
        data.address || "",
        data.validityYears ?? null,
        data.logoUrl || "",
      ];

      if (existing) {
        await db.runAsync(
          `UPDATE partner_details
           SET partner_id = ?, username = ?, partner_name = ?, phone_no = ?, cin = ?, gst = ?, address = ?, validity_years = ?, logo_url = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [...values, existing.id]
        );
      } else {
        await db.runAsync(
          `INSERT INTO partner_details
           (partner_id, username, partner_name, phone_no, cin, gst, address, validity_years, logo_url)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          values
        );
      }

      return true;
    } catch (err) {
      const error = err as Error;
      logger.error('Error saving partner details', { error: error.message });
      return false;
    }
  });
};

export const getPartnerDetails = async (): Promise<PartnerDetails | null> => {
  try {
    await openDatabase();
    return await getFirst<PartnerDetails>(
      `SELECT
        partner_id     AS id,
        username       AS username,
        partner_name   AS partnerName,
        phone_no       AS phoneNo,
        cin            AS cin,
        gst            AS gst,
        address        AS address,
        validity_years AS validityYears,
        logo_url       AS logoUrl
       FROM partner_details LIMIT 1`
    );
  } catch (error) {
    logger.error('Error getting partner details', { error });
    return null;
  }
};

export const isAppActivated = async (): Promise<boolean> => {
  try {
    const result = await getFirst<{ value: string }>(
      "SELECT value FROM settings WHERE key = ?",
      ["is_activated"]
    );

    const isActivated = result?.value === "true";
    logger.debug('App activation check', { isActivated });
    return isActivated;
  } catch (error) {
    logger.error('Error checking app activation status', { error });
    return false;
  }
};

export const verifyActivationCode = async (
  activationCode: string
): Promise<boolean> => {
  return withTransaction<boolean>(async (db) => {
    try {
      // First, check if the activation code exists
      const result = await db.getFirstAsync<{ count: number }>(
        "SELECT COUNT(*) as count FROM activation WHERE activation_code = ?",
        activationCode
      );

      if (result && result.count > 0) {
        logger.info('Activation code verified successfully', { activationCode });
        // If code exists, mark as activated
        await db.runAsync(
          "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
          "is_activated",
          "true"
        );
        return true;
      }
      logger.warn('Invalid activation code', { activationCode });
      return false;
    } catch (error) {
      logger.error('Error verifying activation code', { error, activationCode });
      return false;
    }
  });
};

export const getActivationData = async (): Promise<ActivationData | null> => {
  try {
    await openDatabase();
    return await getFirst<ActivationData>(
      `SELECT
        id,
        activation_code AS activationCode,
        device_id       AS deviceId,
        institution_name AS institutionName,
        head_of_institution AS headOfInstitution,
        contact_no      AS contactNo,
        serial_key      AS serialKey,
        is_active       AS isActive,
        created_at      AS activatedAt,
        updated_at      AS updatedAt
       FROM activation LIMIT 1`
    );
  } catch (error) {
    logger.error('Error getting activation data', { error });
    return null;
  }
};

export const closeDatabase = async (): Promise<void> => {
  if (!db) {
    logger.debug('No active database connection to close');
    return;
  }
  
  try {
    logger.info('Closing database connection');
    await db.closeAsync();
    db = null;
    logger.info('Database connection closed successfully');
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Error closing database connection', { error: errorMessage });
    throw new DatabaseError('Failed to close database', 'DB_CLOSE_ERROR', { error });
  }
};

let openDatabaseInFlight: Promise<DatabaseInitializationResult> | null = null;

export const openDatabase = async (): Promise<DatabaseInitializationResult> => {
  if (!openDatabaseInFlight) {
    openDatabaseInFlight = (async (): Promise<DatabaseInitializationResult> => {
      try {
        await getDatabase();

        const isNew = await checkIfDatabaseIsNew();
        if (isNew) {
          logger.info('Initializing new database');
        } else {
          logger.debug('Using existing database');
        }
        await initializeDatabase();

        return { isNew };
      } catch (error) {
        logger.error('Failed to open database', { error });
        return { isNew: true };
      }
    })().finally(() => {
      openDatabaseInFlight = null;
    });
  }
  return openDatabaseInFlight;
};

const getCurrentDateKey = (date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Progress and completion only ever go up: paging back through a finished book or
 * rewatching the start of a video doesn't undo it. last_position still follows the
 * user so viewers can resume. Returns whether this call completed the item for the
 * first time (so completions are counted once), or null if the write failed.
 */
export const upsertUserContentProgress = async (
  input: ContentProgressInput
): Promise<{ newlyCompleted: boolean } | null> => {
  return withTransaction(async (db) => {
    try {
      const clampedProgress = typeof input.progressPercent === "number"
        ? Math.max(0, Math.min(100, input.progressPercent))
        : null;
      const completes = input.isCompleted === true || clampedProgress === 100;
      const existing = await db.getFirstAsync<{ isCompleted: number }>(
        "SELECT is_completed AS isCompleted FROM user_content_progress WHERE user_id = ? AND content_uri = ?",
        [input.userId, input.contentUri]
      );

      await db.runAsync(
        `INSERT INTO user_content_progress (
          user_id, content_uri, content_name, content_type,
          last_position, total_units, progress_percent, is_completed,
          last_opened_at, last_updated_at, completed_at, time_spent_seconds
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ?, ?)
        ON CONFLICT(user_id, content_uri) DO UPDATE SET
          content_name = excluded.content_name,
          content_type = excluded.content_type,
          last_position = COALESCE(excluded.last_position, user_content_progress.last_position),
          total_units = COALESCE(excluded.total_units, user_content_progress.total_units),
          progress_percent = MAX(COALESCE(user_content_progress.progress_percent, 0), COALESCE(excluded.progress_percent, 0)),
          is_completed = MAX(COALESCE(user_content_progress.is_completed, 0), excluded.is_completed),
          last_opened_at = CURRENT_TIMESTAMP,
          last_updated_at = CURRENT_TIMESTAMP,
          completed_at = COALESCE(user_content_progress.completed_at, excluded.completed_at),
          time_spent_seconds = COALESCE(user_content_progress.time_spent_seconds, 0) + excluded.time_spent_seconds`,
        [
          input.userId,
          input.contentUri,
          input.contentName,
          input.contentType,
          input.lastPosition ?? null,
          input.totalUnits ?? null,
          completes ? 100 : clampedProgress ?? 0,
          completes ? 1 : 0,
          completes ? new Date().toISOString() : null,
          Math.max(0, input.addSeconds ?? 0),
        ]
      );
      return { newlyCompleted: completes && !existing?.isCompleted };
    } catch (error) {
      logger.error("Failed to upsert user content progress", {
        userId: input.userId,
        contentUri: input.contentUri,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }, "upsertUserContentProgress");
};

export const incrementUserDailyProgress = async (
  input: DailyProgressInput
): Promise<boolean> => {
  return withTransaction(async (db) => {
    try {
      const dateKey = getCurrentDateKey();
      await db.runAsync(
        `INSERT INTO user_daily_progress (
          user_id, date_key, minutes_watched, minutes_read,
          quiz_questions_answered, completed_items, sessions, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(user_id, date_key) DO UPDATE SET
          minutes_watched = user_daily_progress.minutes_watched + excluded.minutes_watched,
          minutes_read = user_daily_progress.minutes_read + excluded.minutes_read,
          quiz_questions_answered = user_daily_progress.quiz_questions_answered + excluded.quiz_questions_answered,
          completed_items = user_daily_progress.completed_items + excluded.completed_items,
          sessions = user_daily_progress.sessions + excluded.sessions,
          updated_at = CURRENT_TIMESTAMP`,
        [
          input.userId,
          dateKey,
          input.minutesWatched ?? 0,
          input.minutesRead ?? 0,
          input.quizQuestionsAnswered ?? 0,
          input.completedItems ?? 0,
          input.sessions ?? 0,
        ]
      );
      return true;
    } catch (error) {
      logger.error("Failed to increment daily progress", {
        userId: input.userId,
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }, "incrementUserDailyProgress");
};

/** Events worth a line in Recent Activity; checkpoints, closes and single quiz answers are noise. */
export const MEANINGFUL_ACTIVITY = ["opened", "completed", "quiz_completed", "error"];

export const addUserRecentActivity = async (
  input: RecentActivityInput
): Promise<boolean> => {
  return withTransaction(async (db) => {
    try {
      await db.runAsync(
        `INSERT INTO user_recent_activity (
          user_id, content_uri, content_name, content_type, event_type, event_value
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        [
          input.userId,
          input.contentUri,
          input.contentName,
          input.contentType,
          input.eventType,
          input.eventValue ?? 0,
        ]
      );

      await db.runAsync(
        `DELETE FROM user_recent_activity
         WHERE user_id = ?
           AND id NOT IN (
             SELECT id FROM user_recent_activity
             WHERE user_id = ?
             ORDER BY created_at DESC
             LIMIT 200
           )`,
        [input.userId, input.userId]
      );

      return true;
    } catch (error) {
      logger.error("Failed to add recent activity", {
        userId: input.userId,
        contentUri: input.contentUri,
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }, "addUserRecentActivity");
};

const calculateStreakDays = (dates: string[]): number => {
  if (!dates.length) return 0;
  const uniqueDates = Array.from(new Set(dates)).sort((a, b) => b.localeCompare(a));
  const today = getCurrentDateKey();
  const yesterday = getCurrentDateKey(new Date(Date.now() - 24 * 60 * 60 * 1000));

  if (uniqueDates[0] !== today && uniqueDates[0] !== yesterday) {
    return 0;
  }

  let streak = 0;
  let cursor = new Date();
  if (uniqueDates[0] === yesterday) {
    cursor = new Date(Date.now() - 24 * 60 * 60 * 1000);
  }

  for (const dateKey of uniqueDates) {
    const currentKey = getCurrentDateKey(cursor);
    if (dateKey !== currentKey) break;
    streak += 1;
    cursor = new Date(cursor.getTime() - 24 * 60 * 60 * 1000);
  }
  return streak;
};

type ProgressRowForFolders = {
  contentUri: string;
  contentType: ProgressContentType;
  progressPercent: number;
  lastPosition: number;
  isCompleted: number;
  lastUpdatedAt: string;
  timeSpentSeconds: number;
};

const buildFolderAggregates = (
  rows: ProgressRowForFolders[],
  libraryRoot: string | null
): {
  classBreakdown: ClassProgressBreakdown[];
  classContentTypeBreakdown: ClassContentTypeBreakdown[];
} => {
  type FolderAgg = {
    itemCount: number;
    completedCount: number;
    sumProgress: number;
    sumMinutes: number;
    lastUpdatedAt: string;
  };

  const merge = (
    agg: FolderAgg | undefined,
    row: ProgressRowForFolders,
    completed: boolean,
    pct: number,
    minutes: number
  ): FolderAgg => {
    const base =
      agg ??
      ({
        itemCount: 0,
        completedCount: 0,
        sumProgress: 0,
        sumMinutes: 0,
        lastUpdatedAt: row.lastUpdatedAt,
      } as FolderAgg);
    base.itemCount += 1;
    if (completed) base.completedCount += 1;
    base.sumProgress += pct;
    base.sumMinutes += minutes;
    if (row.lastUpdatedAt > base.lastUpdatedAt) base.lastUpdatedAt = row.lastUpdatedAt;
    return base;
  };

  const byFolder = new Map<string, FolderAgg>();
  const byFolderType = new Map<string, FolderAgg>();

  for (const row of rows) {
    const folder = getTopFolderUnderContentRoot(row.contentUri, libraryRoot);
    const completed = Number(row.isCompleted) === 1;
    const pct = Number(row.progressPercent ?? 0);
    const minutes = Number(row.timeSpentSeconds ?? 0) / 60;

    byFolder.set(folder, merge(byFolder.get(folder), row, completed, pct, minutes));

    const compoundKey = `${folder}\0${row.contentType}`;
    byFolderType.set(
      compoundKey,
      merge(byFolderType.get(compoundKey), row, completed, pct, minutes)
    );
  }

  const orderedFolders = sortFolderLabels([...byFolder.keys()]);

  const classBreakdown: ClassProgressBreakdown[] = orderedFolders.map((name) => {
    const a = byFolder.get(name)!;
    const n = Math.max(1, a.itemCount);
    return {
      className: name,
      itemCount: a.itemCount,
      completedCount: a.completedCount,
      averageProgress: Math.round((a.sumProgress / n) * 10) / 10,
      minutesSpent: Math.round(a.sumMinutes * 10) / 10,
      lastUpdatedAt: a.lastUpdatedAt,
    };
  });

  const folderOrder = new Map(orderedFolders.map((name, index) => [name, index]));

  const classContentTypeBreakdown: ClassContentTypeBreakdown[] = [...byFolderType.entries()].map(
    ([key, a]) => {
      const [folderName, contentType] = key.split("\0") as [string, ProgressContentType];
      const n = Math.max(1, a.itemCount);
      return {
        className: folderName,
        contentType,
        itemCount: a.itemCount,
        completedCount: a.completedCount,
        averageProgress: Math.round((a.sumProgress / n) * 10) / 10,
      };
    }
  );

  classContentTypeBreakdown.sort((x, y) => {
    const ox = folderOrder.get(x.className) ?? 999;
    const oy = folderOrder.get(y.className) ?? 999;
    if (ox !== oy) return ox - oy;
    return x.contentType.localeCompare(y.contentType);
  });

  return { classBreakdown, classContentTypeBreakdown };
};

export const getUserProgressDashboard = async (
  userId: number,
  contentLibraryRoot: string | null
): Promise<ProgressDashboardData> => {
  try {
    await openDatabase();
    const database = await getDatabase();

    const libraryRoot = contentLibraryRoot;

    const summaryRow =
      (await database.getFirstAsync<{
        totalMinutes7d: number;
        completedItems7d: number;
        sessions7d: number;
      }>(
        `SELECT
          COALESCE(SUM(minutes_watched + minutes_read), 0) AS totalMinutes7d,
          COALESCE(SUM(completed_items), 0) AS completedItems7d,
          COALESCE(SUM(sessions), 0) AS sessions7d
         FROM user_daily_progress
         WHERE user_id = ? AND date_key >= date('now', '-6 day')`,
        [userId]
      )) ?? {
        totalMinutes7d: 0,
        completedItems7d: 0,
        sessions7d: 0,
      };

    const streakRows = await database.getAllAsync<{ dateKey: string }>(
      `SELECT DISTINCT date_key AS dateKey
       FROM user_daily_progress
       WHERE user_id = ? AND (minutes_watched + minutes_read + quiz_questions_answered + completed_items + sessions) > 0
       ORDER BY date_key DESC`,
      [userId]
    );

    const continueLearning = await database.getAllAsync<ContinueLearningItem>(
      `SELECT
        content_uri AS contentUri,
        content_name AS contentName,
        content_type AS contentType,
        progress_percent AS progressPercent,
        last_position AS lastPosition,
        total_units AS totalUnits,
        is_completed AS isCompleted,
        last_opened_at AS lastOpenedAt,
        last_updated_at AS lastUpdatedAt
       FROM user_content_progress
       WHERE user_id = ?
       ORDER BY is_completed ASC, last_updated_at DESC
       LIMIT 12`,
      [userId]
    );

    const breakdown = await database.getAllAsync<ProgressBreakdown>(
      `SELECT
        content_type AS contentType,
        COUNT(*) AS itemCount,
        SUM(CASE WHEN is_completed = 1 THEN 1 ELSE 0 END) AS completedCount,
        ROUND(AVG(progress_percent), 1) AS averageProgress
       FROM user_content_progress
       WHERE user_id = ?
       GROUP BY content_type
       ORDER BY itemCount DESC`,
      [userId]
    );

    const progressRows = await database.getAllAsync<ProgressRowForFolders>(
      `SELECT
        content_uri AS contentUri,
        content_type AS contentType,
        progress_percent AS progressPercent,
        last_position AS lastPosition,
        is_completed AS isCompleted,
        last_updated_at AS lastUpdatedAt,
        COALESCE(time_spent_seconds, 0) AS timeSpentSeconds
       FROM user_content_progress
       WHERE user_id = ?`,
      [userId]
    );

    const { classBreakdown, classContentTypeBreakdown } = buildFolderAggregates(
      progressRows,
      libraryRoot
    );

    // One line per item: its latest meaningful event, with the item's current progress.
    // (Older app versions also logged every checkpoint, close and quiz answer; skip those.)
    const recentActivityRows = await database.getAllAsync<Omit<RecentActivityItem, "isCompleted"> & { isCompleted: number }>(
      `SELECT
        a.content_uri AS contentUri,
        a.content_name AS contentName,
        a.content_type AS contentType,
        a.event_type AS eventType,
        a.event_value AS eventValue,
        a.created_at AS createdAt,
        COALESCE(p.progress_percent, 0) AS progressPercent,
        COALESCE(p.is_completed, 0) AS isCompleted
       FROM user_recent_activity a
       JOIN (
         SELECT MAX(id) AS id FROM user_recent_activity
         WHERE user_id = ? AND event_type IN (${MEANINGFUL_ACTIVITY.map(() => "?").join(", ")})
         GROUP BY content_uri
       ) latest ON latest.id = a.id
       LEFT JOIN user_content_progress p ON p.user_id = a.user_id AND p.content_uri = a.content_uri
       ORDER BY a.id DESC
       LIMIT 20`,
      [userId, ...MEANINGFUL_ACTIVITY]
    );
    const recentActivity = recentActivityRows.map((row) => ({
      ...row,
      isCompleted: Boolean(row.isCompleted),
      progressPercent: Number(row.progressPercent ?? 0),
    }));

    return {
      summary: {
        totalMinutes7d: Number(summaryRow.totalMinutes7d ?? 0),
        completedItems7d: Number(summaryRow.completedItems7d ?? 0),
        sessions7d: Number(summaryRow.sessions7d ?? 0),
        streakDays: calculateStreakDays(streakRows.map((row) => row.dateKey)),
      },
      continueLearning: continueLearning.map((item) => ({
        ...item,
        isCompleted: Boolean((item as unknown as { isCompleted: number }).isCompleted),
        progressPercent: Boolean((item as unknown as { isCompleted: number }).isCompleted)
          ? Math.max(100, Number(item.progressPercent ?? 0))
          : Number(item.progressPercent ?? 0),
      })),
      breakdown,
      classBreakdown: classBreakdown.map((item) => ({
        ...item,
        itemCount: Number(item.itemCount ?? 0),
        completedCount: Number(item.completedCount ?? 0),
        averageProgress: Number(item.averageProgress ?? 0),
        minutesSpent: Number(item.minutesSpent ?? 0),
      })),
      classContentTypeBreakdown: classContentTypeBreakdown.map((item) => ({
        ...item,
        itemCount: Number(item.itemCount ?? 0),
        completedCount: Number(item.completedCount ?? 0),
        averageProgress: Number(item.averageProgress ?? 0),
      })),
      recentActivity,
      contentLibraryRoot: libraryRoot,
    };
  } catch (error) {
    logger.error("Failed to get user progress dashboard", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      summary: {
        totalMinutes7d: 0,
        completedItems7d: 0,
        sessions7d: 0,
        streakDays: 0,
      },
      continueLearning: [],
      breakdown: [],
      classBreakdown: [],
      classContentTypeBreakdown: [],
      recentActivity: [],
      contentLibraryRoot: null,
    };
  }
};

const checkIfDatabaseIsNew = async (): Promise<boolean> => {
  try {
    const result = await getFirst<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='settings'"
    );
    return !result;
  } catch (error) {
    logger.error('Error checking if database is new', { error });
    return true; // Assume it's new if there's an error
  }
};

// User management functions
export const saveUser = async (userData: UserData): Promise<boolean> => {
  return withTransaction(async (db) => {
    try {
      const existingUser = await db.getFirstAsync<{ id: number }>(
        "SELECT id FROM users WHERE username = ?",
        userData.username
      );

      if (existingUser) {
        logger.info('Updating existing user', { username: userData.username });
        // Update existing user
        await db.runAsync(
          `UPDATE users 
           SET name = ?,
               password = ?,
               role = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [
            userData.name,
            userData.password,
            userData.role || 'Admin',
            existingUser.id
          ]
        );
      } else {
        logger.info('Creating new user', { username: userData.username, role: userData.role });
        // Insert new user
        await db.runAsync(
          `INSERT INTO users 
           (name, username, password, role)
           VALUES (?, ?, ?, ?)`,
          [
            userData.name,
            userData.username,
            userData.password,
            userData.role || 'Admin'
          ]
        );
      }
      return true;
    } catch (error) {
      const dbError = new DatabaseError(
        'Failed to save user',
        'USER_SAVE_ERROR',
        { 
          username: userData.username,
          originalError: error instanceof Error ? error.message : String(error)
        }
      );
      
      logger.error(dbError.message, {
        code: dbError.code,
        details: dbError.details,
        stack: dbError.stack
      });
      
      return false;
    }
  });
};

export const getUserByUsername = async (username: string): Promise<UserData | null> => {
  try {
    return await getFirst<UserData>(
      `SELECT 
        id, name, username, password, role,
        created_at as createdAt, updated_at as updatedAt
       FROM users WHERE username = ?`,
      username
    );
  } catch (error) {
    console.error("Error getting user:", error);
    return null;
  }
};

export const deleteUser = async (username: string): Promise<boolean> => {
  return withTransaction(async (db) => {
    try {
      await db.runAsync("DELETE FROM users WHERE username = ?", username);
      return true;
    } catch (error) {
      console.error("Error deleting user:", error);
      return false;
    }
  });
};

export const verifyUser = async (username: string, password: string): Promise<boolean> => {
  try {
    const user = await getFirst<{ count: number }>(
      "SELECT COUNT(*) as count FROM users WHERE username = ? AND password = ?",
      username,
      password
    );
    return user?.count === 1;
  } catch (error) {
    console.error("Error verifying user:", error);
    return false;
  }
};

export const saveContentPath = async (path: string, name: string): Promise<boolean> => {
  return withTransaction(async (db) => {
    try {
      logger.info('Saving content path', { path, name });
      
      // First, set all paths to inactive
      await db.runAsync('UPDATE content_paths SET is_active = 0');
      
      // Check if path already exists
      const existingPath = await db.getFirstAsync<{id: number}>(
        'SELECT id FROM content_paths WHERE path = ?',
        [path]
      );
      
      let result;
      if (existingPath) {
        logger.debug('Updating existing content path', { path, name });
        // Update existing path
        result = await db.runAsync(
          'UPDATE content_paths SET is_active = 1, updated_at = CURRENT_TIMESTAMP, name = ? WHERE path = ?',
          [name, path]
        );
      } else {
        logger.debug('Creating new content path', { path, name });
        // Insert new path
        result = await db.runAsync(
          'INSERT INTO content_paths (path, name, is_active) VALUES (?, ?, 1)',
          [path, name]
        );
      }
      
      const success = result.changes > 0;
      if (success) {
        logger.info('Content path saved successfully', { path, name });
      } else {
        logger.warn('No changes made when saving content path', { path, name });
      }
      
      return success;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to save content path', { 
        path, 
        name,
        error: errorMessage
      });
      return false;
    }
  }, 'saveContentPath');
};

export const getActiveContentPath = async (): Promise<ContentPath | null> => {
  try {
    logger.debug('Fetching active content path');
    await openDatabase();
    
    const result = await getFirst<ContentPath>(
      'SELECT * FROM content_paths WHERE is_active = 1 ORDER BY updated_at DESC LIMIT 1'
    );
    
    if (result) {
      logger.debug('Found active content path', { path: result.path });
    } else {
      logger.debug('No active content path found');
    }
    
    return result;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Error getting active content path', { error: errorMessage });
    return null;
  }
};

export const saveCatalog = async (catalog: CatalogData): Promise<boolean> => {
  return withTransaction(async (db) => {
    try {
      await db.runAsync('DELETE FROM catalog_syllabi');
      await db.runAsync('DELETE FROM catalog_languages');
      await db.runAsync('DELETE FROM catalog_classes');

      for (const item of catalog.syllabi) {
        await db.runAsync('INSERT OR REPLACE INTO catalog_syllabi (id, name) VALUES (?, ?)', [item.id, item.name]);
      }
      for (const item of catalog.languages) {
        await db.runAsync('INSERT OR REPLACE INTO catalog_languages (id, name) VALUES (?, ?)', [item.id, item.name]);
      }
      for (const item of catalog.classes) {
        await db.runAsync('INSERT OR REPLACE INTO catalog_classes (id, name) VALUES (?, ?)', [item.id, item.name]);
      }

      logger.info('Catalog saved', {
        syllabi: catalog.syllabi.length,
        languages: catalog.languages.length,
        classes: catalog.classes.length,
      });
      return true;
    } catch (error) {
      logger.error('Failed to save catalog', { error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  }, 'saveCatalog');
};

export const getCatalog = async (): Promise<CatalogData> => {
  try {
    await openDatabase();
    const database = await getDatabase();
    const syllabi = await database.getAllAsync<CatalogItem>('SELECT id, name FROM catalog_syllabi ORDER BY name');
    const languages = await database.getAllAsync<CatalogItem>('SELECT id, name FROM catalog_languages ORDER BY name');
    const classes = await database.getAllAsync<CatalogItem>('SELECT id, name FROM catalog_classes ORDER BY name');
    return { syllabi, languages, classes };
  } catch (error) {
    logger.error('Failed to get catalog', { error: error instanceof Error ? error.message : String(error) });
    return { syllabi: [], languages: [], classes: [] };
  }
};

// Local mirror of the server's resolved enabledFeatures (see getEnabledFeatures
// in osiris-backend-apis/src/v2/helpers.js) — controls which optional bottom-nav
// tabs app/(tabs)/_layout.tsx shows. `null` means "never synced" and must be
// treated as "show everything" (matches the backend's own default-open
// behavior for a product key that's never had its features edited); passing
// `null` here is a no-op so an old backend response without this field can't
// regress a device that already has flags saved.
export const saveEnabledFeatures = async (keys: string[] | null): Promise<boolean> => {
  if (keys === null) return true;

  return withTransaction(async (db) => {
    try {
      await db.runAsync('DELETE FROM feature_flags');
      for (const key of keys) {
        await db.runAsync('INSERT OR REPLACE INTO feature_flags (feature_key) VALUES (?)', [key]);
      }
      await db.runAsync(
        "INSERT INTO settings (key, value) VALUES ('features_synced', '1') ON CONFLICT(key) DO UPDATE SET value = '1'"
      );
      logger.info('Enabled features saved', { count: keys.length });
      return true;
    } catch (error) {
      logger.error('Failed to save enabled features', { error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  }, 'saveEnabledFeatures');
};

export const getEnabledFeatures = async (): Promise<string[] | null> => {
  try {
    await openDatabase();
    const database = await getDatabase();
    const synced = await database.getFirstAsync<{ value: string }>(
      "SELECT value FROM settings WHERE key = 'features_synced'"
    );
    if (!synced) return null;

    const rows = await database.getAllAsync<{ feature_key: string }>('SELECT feature_key FROM feature_flags');
    return rows.map((r) => r.feature_key);
  } catch (error) {
    logger.error('Failed to get enabled features', { error: error instanceof Error ? error.message : String(error) });
    return null;
  }
};

export const hasContentPath = async (): Promise<boolean> => {
  try {
    logger.debug('Checking for existing content path');
    await openDatabase();
    
    const result = await getFirst<{count: number}>(
      'SELECT COUNT(*) as count FROM content_paths WHERE is_active = 1'
    );
    
    const hasPath = result ? result.count > 0 : false;
    logger.debug(hasPath ? 'Active content path exists' : 'No active content path found');
    
    return hasPath;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Error checking for content path', { error: errorMessage });
    return false;
  }
};
