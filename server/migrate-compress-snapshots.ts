import pg from 'pg';
import { compressContent, isCompressed } from './compression';

async function migrateExistingSnapshots() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set');
  }

  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

  try {
    const countResult = await pool.query('SELECT COUNT(*) as total FROM page_snapshots');
    const total = parseInt(countResult.rows[0].total, 10);
    console.log(`Found ${total} page_snapshots rows to check`);

    if (total === 0) {
      console.log('No rows to migrate');
      return;
    }

    const batchSize = 100;
    let offset = 0;
    let compressed = 0;
    let skipped = 0;

    while (offset < total) {
      const batch = await pool.query(
        'SELECT id, content FROM page_snapshots ORDER BY id LIMIT $1 OFFSET $2',
        [batchSize, offset]
      );

      for (const row of batch.rows) {
        if (isCompressed(row.content)) {
          skipped++;
          continue;
        }

        const compressedContent = compressContent(row.content);
        await pool.query(
          'UPDATE page_snapshots SET content = $1 WHERE id = $2',
          [compressedContent, row.id]
        );
        compressed++;
      }

      offset += batchSize;
      console.log(`Processed ${Math.min(offset, total)}/${total} rows (${compressed} compressed, ${skipped} already compressed)`);
    }

    console.log(`Migration complete: ${compressed} rows compressed, ${skipped} already compressed`);
  } finally {
    await pool.end();
  }
}

migrateExistingSnapshots().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
