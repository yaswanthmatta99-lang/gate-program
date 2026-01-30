require('dotenv').config();
const express = require("express");
const sqlite3 = require("sqlite3").verbose();
const bodyParser = require("body-parser");
const cors = require("cors");
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Configure multer for file storage
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        // Create uploads directory if it doesn't exist
        const uploadDir = path.join(__dirname, 'uploads');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        
        // Create subdirectories for resumes and photos
        const type = file.fieldname === 'resume' ? 'resumes' : 'photos';
        const dir = path.join(uploadDir, type);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        cb(null, dir);
    },
    filename: function (req, file, cb) {
        // Generate a unique filename with timestamp and original name
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, uniqueSuffix + ext);
    }
});

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Initialize Express app
const app = express();
// Server will use PORT environment variable if available, otherwise default to 4000

// Serve static files from uploads directory
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Enable CORS for all routes
const allowedOrigins = [
    'http://localhost:4000',
    'https://candiddate-enroll.netlify.app',
    'https://gate-program-production.up.railway.app'
];

app.use(cors({
    origin: function(origin, callback) {
        // Allow requests with no origin (like mobile apps or curl requests)
        if (!origin) return callback(null, true);
        
        if (allowedOrigins.indexOf(origin) === -1) {
            const msg = 'The CORS policy for this site does not allow access from the specified Origin.';
            return callback(new Error(msg), false);
        }
        return callback(null, true);
    },
    methods: ['GET', 'POST', 'PUT'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true
}));

// Log all requests
app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
    next();
});

// Database setup
const db = new sqlite3.Database('./database.db', (err) => {
    if (err) {
        console.error('Error connecting to database:', err);
        process.exit(1);
    }
    console.log('Connected to SQLite database');
    
    // Create tables if they don't exist
    db.serialize(() => {
        db.run(`
            CREATE TABLE IF NOT EXISTS candidates (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                registration_number TEXT UNIQUE NOT NULL,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL,
                course TEXT NOT NULL,
                qualification TEXT NOT NULL,
                year_of_passout INTEGER,
                reference TEXT,
                position TEXT NOT NULL,
                purpose TEXT NOT NULL,
                resume_path TEXT,
                photo_path TEXT,
                status TEXT DEFAULT 'pending',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);

        db.run(`
            CREATE TABLE IF NOT EXISTS interview_queue (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                candidate_id INTEGER NOT NULL,
                position INTEGER NOT NULL,
                status TEXT DEFAULT 'waiting',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (candidate_id) REFERENCES candidates (id)
            )
        `);
    });
});

// Helper function to get relative path for storage in database
const getRelativePath = (fullPath) => {
    if (!fullPath) return null;
    // Convert to forward slashes for consistent path handling
    const path = fullPath.replace(/\\/g, '/');
    console.log('Original path:', fullPath);
    console.log('Processed path:', path);
    const relativePath = path.split('backend/').pop();
    console.log('Relative path:', relativePath);
    return relativePath;
};

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Generate 4-digit registration number
function generateRegNo(callback) {
    db.get('SELECT MAX(CAST(registration_number AS INTEGER)) as maxRegNo FROM candidates', (err, row) => {
        if (err) {
            console.error('Error getting max registration number:', err);
            return callback(err);
        }
        
        let nextRegNo = 1;
        if (row && row.maxRegNo) {
            nextRegNo = parseInt(row.maxRegNo, 10) + 1;
        }
        
        // Format as 4-digit number with leading zeros
        const formattedRegNo = nextRegNo.toString().padStart(4, '0');
        console.log('Generated registration number:', formattedRegNo);
        callback(null, formattedRegNo);
    });
}

// Register new candidate
app.post('/register', upload.fields([
    { name: 'resume', maxCount: 1 },
    { name: 'photo', maxCount: 1 }
]), (req, res) => {
    console.log('Registration request received:', req.body);
    
    // Generate registration number
    generateRegNo(async (err, regNo) => {
        if (err) {
            console.error('Error generating registration number:', err);
            return res.status(500).json({ 
                success: false, 
                error: 'Failed to generate registration number',
                details: process.env.NODE_ENV === 'development' ? err.message : undefined
            });
        }
        
        // Get file paths from multer
        const resumePath = req.files && req.files['resume'] ? req.files['resume'][0].path : null;
        const photoPath = req.files && req.files['photo'] ? req.files['photo'][0].path : null;
        
        // Get relative paths for database storage
        const relativeResumePath = resumePath ? getRelativePath(resumePath) : null;
        const relativePhotoPath = photoPath ? getRelativePath(photoPath) : null;

            // Insert into database
        db.serialize(() => {
            db.run('BEGIN TRANSACTION');
            
            // Insert candidate
            const stmt = db.prepare(`
                INSERT INTO candidates (
                    registration_number, name, email, phone, course, 
                    qualification, year_of_passout, reference, position, 
                    purpose, resume_path, photo_path
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);

            stmt.run(
                regNo,
                req.body.name,
                req.body.email,
                req.body.phone,
                req.body.course,
                req.body.qualification,
                req.body.yearOfPassout || null,
                req.body.reference || null,
                req.body.position,
                req.body.purpose,
                relativeResumePath,
                relativePhotoPath,
                function(err) {
                    if (err) {
                        console.error('Error inserting candidate:', err);
                        db.run('ROLLBACK');
                        return res.status(500).json({
                            success: false,
                            error: 'Failed to register candidate',
                            details: process.env.NODE_ENV === 'development' ? err.message : undefined
                        });
                    }
                    
                    const candidateId = this.lastID;
                    
                    // Get next position in queue
                    db.get('SELECT IFNULL(MAX(position), 0) as max_pos FROM interview_queue', [], (err, row) => {
                        if (err) {
                            console.error('Error getting max position:', err);
                            db.run('ROLLBACK');
                            return res.status(500).json({
                                success: false,
                                error: 'Failed to get queue position',
                                details: process.env.NODE_ENV === 'development' ? err.message : undefined
                            });
                        }
                        
                        const nextPosition = (row ? row.max_pos : 0) + 1;
                        
                        // Insert into interview queue
                        db.run(
                            'INSERT INTO interview_queue (candidate_id, position) VALUES (?, ?)',
                            [candidateId, nextPosition],
                            function(err) {
                                if (err) {
                                    console.error('Error adding to interview queue:', err);
                                    db.run('ROLLBACK');
                                    return res.status(500).json({
                                        success: false,
                                        error: 'Failed to add to interview queue',
                                        details: process.env.NODE_ENV === 'development' ? err.message : undefined
                                    });
                                }
                                
                                // Commit transaction
                                db.run('COMMIT', (err) => {
                                    if (err) {
                                        console.error('Error committing transaction:', err);
                                        db.run('ROLLBACK');
                                        return res.status(500).json({
                                            success: false,
                                            error: 'Failed to complete registration',
                                            details: process.env.NODE_ENV === 'development' ? err.message : undefined
                                        });
                                    }
                                    
                                    // Success response
                                    res.json({
                                        success: true,
                                        message: 'Registration successful',
                                        registration_number: regNo,
                                        queue_position: nextPosition,
                                        candidates_ahead: nextPosition - 1
                                    });
                                });
                            }
                        );
                    });
                }
            );
            
            stmt.finalize();
        });
    });
});

// Get queue position for a candidate
app.get('/queue/position/:regNo', (req, res) => {
    const { regNo } = req.params;
    
    db.get(`
        SELECT c.registration_number, iq.position, 
               (SELECT COUNT(*) FROM interview_queue WHERE status = 'waiting' AND position < iq.position) as ahead_in_queue
        FROM candidates c
        LEFT JOIN interview_queue iq ON c.id = iq.candidate_id
        WHERE c.registration_number = ? AND iq.status = 'waiting'
    `, [regNo], (err, row) => {
        if (err) {
            console.error('Error getting queue position:', err);
            return res.status(500).json({
                success: false,
                error: 'Failed to get queue position'
            });
        }
        
        if (!row) {
            return res.status(404).json({
                success: false,
                error: 'Candidate not found in queue'
            });
        }
        
        res.json({
            success: true,
            registration_number: row.registration_number,
            queue_position: row.position,
            candidates_ahead: row.ahead_in_queue || 0
        });
    });
});

// Get all candidates (admin)
app.get('/admin/candidates', (req, res) => {
    const searchTerm = req.query.search || '';
    
    let query = `
        SELECT 
            c.id,
            c.registration_number,
            c.name,
            c.email,
            c.phone,
            c.course,
            c.qualification,
            c.year_of_passout as yearOfPassout,
            c.reference,
            c.position,
            c.purpose,
            c.status,
            c.created_at as createdAt,
            c.resume_path as resumePath,
            c.photo_path as photoPath,
            iq.position as queue_position,
            (SELECT COUNT(*) FROM interview_queue WHERE status = 'waiting') as total_in_queue
        FROM candidates c
        LEFT JOIN interview_queue iq ON c.id = iq.candidate_id
    `;
    
    const params = [];
    
    if (searchTerm) {
        query += ` WHERE 
            c.name LIKE ? OR 
            c.email LIKE ? OR 
            c.registration_number LIKE ? OR
            c.phone LIKE ?`;
        const searchPattern = `%${searchTerm}%`;
        params.push(searchPattern, searchPattern, searchPattern, searchPattern);
    }
    
    query += ' ORDER BY c.created_at DESC';
    
    console.log('Executing query:', query, 'with params:', params);
    
    db.all(query, params, (err, rows) => {
        if (err) {
            console.error('Error fetching candidates:', err);
            return res.status(500).json({
                success: false,
                error: 'Failed to fetch candidates',
                details: process.env.NODE_ENV === 'development' ? err.message : undefined
            });
        }
        
        console.log('Fetched candidates:', rows);
        res.json(rows);
    });
});

// Update candidate status
app.put('/admin/candidates/:id/status', (req, res) => {
    const { id } = req.params;
    const { status } = req.body;

    if (!status) {
        return res.status(400).json({ success: false, error: 'Status is required' });
    }

    // Simple update query without updated_at check
    const updateQuery = `
        UPDATE candidates 
        SET status = ?
        WHERE id = ?
    `;

    db.run(updateQuery, [status, id], function(err) {
        if (err) {
            console.error('Error updating status:', err);
            return res.status(500).json({ 
                success: false, 
                error: 'Failed to update status',
                details: process.env.NODE_ENV === 'development' ? err.message : undefined
            });
        }
        
        if (this.changes === 0) {
            return res.status(404).json({ success: false, error: 'Candidate not found' });
        }
        
        // Also update the queue status if needed
        if (status === 'completed' || status === 'rejected') {
            const updateQueueQuery = `
                UPDATE interview_queue 
                SET status = ?
                WHERE candidate_id = ?
            `;
            
            db.run(updateQueueQuery, [status, id], (err) => {
                if (err) {
                    console.error('Error updating queue status:', err);
                    // Don't fail the request, just log the error
                }
                
                // Update positions of remaining candidates
                db.run(`
                    WITH RankedCandidates AS (
                        SELECT id, ROW_NUMBER() OVER (ORDER BY position) as new_position
                        FROM interview_queue
                        WHERE status = 'waiting'
                    )
                    UPDATE interview_queue
                    SET position = (
                        SELECT new_position
                        FROM RankedCandidates
                        WHERE RankedCandidates.id = interview_queue.id
                    )
                    WHERE id IN (SELECT id FROM RankedCandidates);
                `, (err) => {
                    if (err) {
                        console.error('Error updating queue positions:', err);
                        // Don't fail the request, just log the error
                    }
                    
                    res.json({ success: true, message: 'Status updated successfully' });
                });
            });
        } else {
            res.json({ success: true, message: 'Status updated successfully' });
        }
    });
});

// Check application status
app.get('/check-status/:regNo', (req, res) => {
    const { regNo } = req.params;
    
    db.get(`
        SELECT 
            c.registration_number,
            c.name,
            c.status,
            iq.position as queue_position,
            (SELECT COUNT(*) FROM interview_queue WHERE status = 'waiting') as total_in_queue
        FROM candidates c
        LEFT JOIN interview_queue iq ON c.id = iq.candidate_id
        WHERE c.registration_number = ?
    `, [regNo], (err, row) => {
        if (err) {
            console.error('Error checking status:', err);
            return res.status(500).json({
                success: false,
                error: 'Failed to check status',
                details: process.env.NODE_ENV === 'development' ? err.message : undefined
            });
        }
        
        if (!row) {
            return res.status(404).json({
                success: false,
                error: 'No application found with this registration number'
            });
        }
        
        res.json({
            success: true,
            registration_number: row.registration_number,
            name: row.name,
            status: row.status,
            queue_position: row.queue_position,
            total_in_queue: row.total_in_queue,
            candidates_ahead: row.queue_position ? row.queue_position - 1 : 0
        });
    });
});

// Health check endpoint
app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok' });
});

// Serve static files from the frontend directory
app.use(express.static(path.join(__dirname, '../frontend')));

// Start server
const PORT = process.env.PORT || 4000;
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running on port ${PORT}`);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
    console.error('Unhandled Rejection:', err);
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err);
    process.exit(1);
});
