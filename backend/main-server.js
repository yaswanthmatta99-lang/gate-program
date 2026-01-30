const express = require("express");
const sqlite3 = require("sqlite3").verbose();
const bodyParser = require("body-parser");
const cors = require("cors");
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        const uploadDir = path.join(__dirname, '../frontend/uploads');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
    fileFilter: function (req, file, cb) {
        // Accept all files for now
        cb(null, true);
    }
});

const app = express();
const PORT = 4000; // Different port from admin server

// Enable CORS
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

// Middleware
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Database connection
const db = new sqlite3.Database(path.join(__dirname, 'database.db'), (err) => {
    if (err) {
        console.error('Error connecting to database:', err);
    } else {
        console.log('Connected to SQLite database');
    }
});

// Generate 4-digit Registration Number
function generateRegNo(callback) {
    db.get("SELECT MAX(CAST(registration_number AS INTEGER)) as maxRegNo FROM candidates", [], (err, row) => {
        if (err) {
            return callback(err);
        }
        
        let nextRegNo = 1001; // Starting number
        if (row && row.maxRegNo) {
            nextRegNo = parseInt(row.maxRegNo) + 1;
            // Ensure it's a 4-digit number
            if (nextRegNo > 9999) {
                nextRegNo = 1001; // Reset if we exceed 9999
            }
        }
        
        // Ensure it's a 4-digit string with leading zeros
        const regNo = nextRegNo.toString().padStart(4, '0');
        callback(null, regNo);
    });
}

// Check application status by registration number
app.get("/check-status/:regNo", (req, res) => {
    let { regNo } = req.params;
    
    // Remove any non-numeric characters
    regNo = regNo.replace(/\D/g, '');
    
    // Validate 4-digit number
    if (!/^\d{4}$/.test(regNo)) {
        return res.status(400).json({ 
            success: false, 
            error: 'Invalid registration number format. Please enter a 4-digit number.' 
        });
    }
    
    db.get(
        `SELECT 
            registration_number as regNo,
            name,
            status,
            status_updated_at as statusUpdatedAt,
            created_at as appliedOn
        FROM candidates 
        WHERE registration_number = ?`, 
        [regNo],
        (err, row) => {
            if (err) {
                console.error('Error checking status:', err);
                return res.status(500).json({ 
                    success: false, 
                    error: 'Error checking application status' 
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
                ...row
            });
        }
    );
});

// Candidate Registration
app.post("/register", upload.fields([
    { name: 'resume', maxCount: 1 },
    { name: 'photo', maxCount: 1 }
]), (req, res) => {
    try {
        const { name, email, phone, course, qualification, yearOfPassout, reference, position, purpose } = req.body;
        const resumeFile = req.files['resume'] ? req.files['resume'][0] : null;
        const photoFile = req.files['photo'] ? req.files['photo'][0] : null;

        if (!name || !email || !phone || !course || !qualification || !yearOfPassout || !resumeFile || !photoFile) {
            return res.status(400).json({
                success: false,
                error: 'Please fill in all required fields and upload both resume and photo.'
            });
        }

        generateRegNo((err, regNo) => {
            if (err) {
                console.error('Error generating registration number:', err);
                return res.status(500).json({
                    success: false,
                    error: 'Failed to generate registration number'
                });
            }

            // Insert into database
            const stmt = db.prepare(`
                INSERT INTO candidates (
                    registration_number,
                    name,
                    email,
                    phone,
                    course,
                    qualification,
                    year_of_passout,
                    reference,
                    position,
                    purpose,
                    resume_path,
                    photo_path,
                    status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
            `);

            stmt.run(
                regNo,
                name,
                email,
                phone,
                course,
                qualification,
                yearOfPassout,
                reference || '',
                position || '',
                purpose || '',
                resumeFile.filename,
                photoFile.filename,
                (err) => {
                    if (err) {
                        console.error('Error saving to database:', err);
                        return res.status(500).json({
                            success: false,
                            error: 'Failed to save application'
                        });
                    }

                    // Add to interview queue
                    db.run(
                        'INSERT INTO interview_queue (candidate_id, status) VALUES (last_insert_rowid(), "waiting")',
                        function(err) {
                            if (err) {
                                console.error('Error adding to interview queue:', err);
                                // Continue even if queue addition fails
                            }
                            
                            res.json({
                                success: true,
                                message: 'Application submitted successfully!',
                                registrationNumber: regNo
                            });
                        }
                    );
                }
            );
        });
    } catch (error) {
        console.error('Error processing registration:', error);
        res.status(500).json({
            success: false,
            error: 'An error occurred while processing your application'
        });
    }
});

// Serve static files from the frontend directory
app.use(express.static(path.join(__dirname, '../frontend'), {
    setHeaders: (res, path) => {
        // Set proper content-type for .js files
        if (path.endsWith('.js')) {
            res.set('Content-Type', 'application/javascript');
        }
    },
    index: false
}));

// Serve the main HTML file for the root route
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// Start the server
app.listen(PORT, () => {
    console.log(`Main application server running at http://localhost:${PORT}`);
});
