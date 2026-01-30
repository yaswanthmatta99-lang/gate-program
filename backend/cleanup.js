const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database.db');

console.log('Starting database cleanup...');

db.serialize(() => {
    // Get the IDs of the 5 most recent candidates
    db.all(
        'SELECT id FROM candidates ORDER BY created_at DESC LIMIT 5',
        [],
        (err, rows) => {
            if (err) {
                console.error('Error getting recent candidates:', err);
                process.exit(1);
            }

            const keepIds = rows.map(row => row.id);
            console.log('Keeping candidates with IDs:', keepIds);

            // Delete candidates not in the keep list
            db.run(
                'DELETE FROM candidates WHERE id NOT IN (' + keepIds.map(() => '?').join(',') + ')',
                keepIds,
                function(err) {
                    if (err) {
                        console.error('Error deleting old candidates:', err);
                        process.exit(1);
                    }
                    console.log(`Deleted ${this.changes} old candidates`);

                    // Clean up interview queue
                    db.run(
                        'DELETE FROM interview_queue WHERE candidate_id NOT IN (SELECT id FROM candidates)',
                        function(err) {
                            if (err) {
                                console.error('Error cleaning up interview queue:', err);
                                process.exit(1);
                            }
                            console.log(`Cleaned up interview queue, removed ${this.changes} entries`);
                            
                            // Reset autoincrement counters
                            db.serialize(() => {
                                db.run('VACUUM', (err) => {
                                    if (err) {
                                        console.error('Error vacuuming database:', err);
                                    } else {
                                        console.log('Database optimized');
                                    }
                                    process.exit(0);
                                });
                            });
                        }
                    );
                }
            );
        }
    );
});
