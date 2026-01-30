const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database.db');

db.serialize(() => {
    // Add updated_at column to candidates table if it doesn't exist
    db.run(`
        ALTER TABLE candidates 
        ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    `, (err) => {
        if (err && !err.message.includes('duplicate column name')) {
            console.error('Error adding updated_at to candidates:', err);
        } else {
            console.log('Successfully added updated_at to candidates table or it already exists');
        }
    });

    // Add updated_at column to interview_queue table if it doesn't exist
    db.run(`
        ALTER TABLE interview_queue 
        ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    `, (err) => {
        if (err && !err.message.includes('duplicate column name')) {
            console.error('Error adding updated_at to interview_queue:', err);
        } else {
            console.log('Successfully added updated_at to interview_queue table or it already exists');
        }
    });
});

db.close();
