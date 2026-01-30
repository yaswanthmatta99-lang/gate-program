const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database.db');

console.log('Starting complete database cleanup...');

db.serialize(() => {
    // Delete all candidates and related data
    db.run('DELETE FROM candidates', function(err) {
        if (err) {
            console.error('Error deleting candidates:', err);
            process.exit(1);
        }
        console.log(`Deleted all (${this.changes}) candidates`);
        
        // Clean up interview queue
        db.run('DELETE FROM interview_queue', function(err) {
            if (err) {
                console.error('Error cleaning up interview queue:', err);
                process.exit(1);
            }
            console.log(`Cleaned up interview queue, removed all entries`);
            
            // Reset autoincrement counters and optimize database
            db.run('VACUUM', (err) => {
                if (err) {
                    console.error('Error vacuuming database:', err);
                    process.exit(1);
                }
                console.log('Database optimized and all data cleared');
                process.exit(0);
            });
        });
    });
});
