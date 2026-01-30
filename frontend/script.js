async function register(event) {

    event.preventDefault();
    
    const form = document.getElementById('registrationForm');
    const resultDiv = document.getElementById('result');
    const submitBtn = form.querySelector('button[type="submit"]');
    
    // Disable submit button to prevent multiple submissions
    submitBtn.disabled = true;
    submitBtn.textContent = 'Processing...';
    resultDiv.textContent = '';
    resultDiv.className = 'result-message';
    
    try {
        // Create FormData object
        const formData = new FormData();
        
        // Add text fields
        formData.append('name', document.getElementById('name').value);
        formData.append('email', document.getElementById('email').value);
        formData.append('phone', document.getElementById('phone').value);
        formData.append('course', document.getElementById('course').value);
        formData.append('qualification', document.getElementById('qualification').value);
        formData.append('yearOfPassout', document.getElementById('yearOfPassout').value);
        formData.append('reference', document.getElementById('reference').value);
        formData.append('position', document.getElementById('position').value);
        formData.append('purpose', document.getElementById('purpose').value);
        
        // Add files
        const resumeFile = document.getElementById('resume').files[0];
        const photoFile = document.getElementById('photo').files[0];
        
        if (resumeFile) formData.append('resume', resumeFile);
        if (photoFile) formData.append('photo', photoFile);
        
        // Show loading state
        resultDiv.textContent = 'Processing your registration...';
        resultDiv.className = 'result-message info';
        
        // Send request to the main application server
        const response = await fetch('http://localhost:4000/register', {
            method: 'POST',
            body: formData,
            headers: {
                'Accept': 'application/json'
            }
        });
        
        // Get response as text first for debugging
        const responseText = await response.text();
        console.log('Raw response:', responseText);
        
        let data;
        try {
            data = JSON.parse(responseText);
            console.log('Parsed response data:', JSON.stringify(data, null, 2));
            
            // Debug: Log all properties of the response
            if (data) {
                console.log('Response contains registration_number:', 'registration_number' in data);
                console.log('Response properties:', Object.keys(data));
            }
        } catch (e) {
            console.error('Failed to parse JSON:', e);
            console.error('Response headers:', Object.fromEntries(response.headers.entries()));
            console.error('Response status:', response.status, response.statusText);
            
            // If we get HTML back, it's likely an error page
            if (responseText.trim().startsWith('<!DOCTYPE') || responseText.trim().startsWith('<html')) {
                console.error('Server returned HTML error page');
                // Try to extract error message from HTML
                const errorMatch = responseText.match(/<pre>(.*?)<\/pre>/s);
                const errorMessage = errorMatch ? errorMatch[1] : 'Server returned an error page';
                throw new Error(errorMessage);
            }
            throw new Error('Invalid response from server: ' + responseText.substring(0, 200));
        }
        
        // Handle non-200 responses
        if (!response.ok) {
            const error = new Error(data.error || 'Registration failed');
            error.response = response;
            error.data = data;
            throw error;
        }
        
        // If we get here, the request was successful
        console.log('Registration successful, data:', data);
        if (data && data.success) {
            // Show success message with registration number
            resultDiv.innerHTML = `
                <div class="success-message">
                    <div class="success-icon">
                        <i class="fas fa-check-circle"></i>
                    </div>
                    <h3>Registration Successful!</h3>
                    <div class="registration-details">
                        <p>Your registration has been received and is being processed.</p>
                        <div class="registration-number">
                            <span class="label">Registration Number:</span>
                            <span class="number" id="regNumber">${data.registration_number || 'Not assigned'}</span>
                        </div>
                        <div class="important-note">
                            <i class="fas fa-exclamation-circle"></i>
                            <span>Please save this number for future reference.</span>
                        </div>
                    </div>
                </div>
            `;
            resultDiv.className = 'result-message success';
            
            // Reset form
            form.reset();
            
            // Auto-hide success message after 10 seconds
            setTimeout(() => {
                resultDiv.textContent = '';
                resultDiv.className = 'result-message';
            }, 10000);
        } else {
            throw new Error(data.error || 'Registration failed. Please try again.');
        }
    } catch (error) {
        console.error('Error:', error);
        let errorMessage = error.message || 'Registration failed. Please try again.';
        
        // If the error is an HTML response, extract a meaningful message
        if (error.message && error.message.includes('<!DOCTYPE')) {
            errorMessage = 'Server returned an HTML error page. The server might be down or misconfigured.';
        }
        
        resultDiv.textContent = `Error: ${errorMessage}`;
        resultDiv.className = 'result-message error';
    } finally {
        // Re-enable submit button
        submitBtn.disabled = false;
        submitBtn.textContent = 'Register';
    }
}

// Function to check application status
async function checkStatus(event) {
    event.preventDefault();
    
    const form = event.target;
    const regNo = form.regNo.value.trim();
    const resultDiv = document.getElementById('statusResult');
    const statusMessage = resultDiv.querySelector('.status-message span');
    const submitBtn = form.querySelector('button[type="submit"]');
    const statusDetails = document.getElementById('statusDetails');
    
    // Reset previous results
    resultDiv.style.display = 'none';
    resultDiv.className = 'status-card';
    statusDetails.innerHTML = '';
    
    if (!regNo) {
        showStatusError('Please enter a registration number');
        return;
    }
    
    // Show loading state
    const originalBtnText = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Checking...';
    
    try {
        // First get the basic status
        const statusResponse = await fetch(`http://localhost:4000/check-status/${encodeURIComponent(regNo)}`);
        const statusData = await statusResponse.json();
        
        if (!statusResponse.ok) {
            throw new Error(statusData.error || 'Failed to check status');
        }
        
        if (!statusData.success) {
            showStatusError('Application not found. Please check your registration number.');
            return;
        }
        
        // Then get the queue position
        let queueData = {};
        try {
            const queueResponse = await fetch(`http://localhost:4000/queue/position/${encodeURIComponent(regNo)}`);
            if (queueResponse.ok) {
                queueData = await queueResponse.json();
            }
        } catch (error) {
            console.error('Error fetching queue position:', error);
            // Continue without queue data if there's an error
        }
        
        // Combine status and queue data
        const data = { ...statusData, ...queueData };
        
        // Update status card
        document.getElementById('statusName').textContent = data.name || '-';
        document.getElementById('statusRegNo').textContent = data.registration_number || data.regNo || '-';
        
        const statusText = document.getElementById('statusText');
        const status = data.status || 'pending';
        statusText.textContent = status;
        statusText.className = `badge badge-${status}`;
        
        // Add icon to status badge
        const statusIcon = document.createElement('i');
        statusIcon.className = `fas ${getStatusIcon(status)}`;
        statusText.prepend(statusIcon);
        
        const formatDate = (dateString) => {
            if (!dateString) return 'N/A';
            const date = new Date(dateString);
            return date.toLocaleDateString('en-US', { 
                year: 'numeric', 
                month: 'short', 
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        };
        
        // Create queue status display if queue data is available
        if (data.queue_position !== undefined) {
            const queueStatus = document.createElement('div');
            queueStatus.className = 'queue-status';
            
            if (status === 'pending') {
                const totalAhead = Math.max(0, (data.queue_position || 0) - 1);
                
                queueStatus.innerHTML = `
                    <div class="queue-position">
                        <i class="fas fa-users"></i>
                        <span>Your position in queue: <strong>${data.queue_position} of ${data.total_in_queue || 'N/A'}</strong></span>
                    </div>
                    <div class="queue-ahead">
                        <i class="fas fa-user-clock"></i>
                        <span>Candidates ahead of you: <strong>${totalAhead}</strong></span>
                    </div>
                    <div class="queue-message">
                        <i class="fas fa-info-circle"></i>
                        <span>${getQueueMessage(data.queue_position, data.total_in_queue)}</span>
                    </div>
                `;
                statusDetails.appendChild(queueStatus);
            } else if (status === 'approved') {
                queueStatus.innerHTML = `
                    <div class="queue-status-message success">
                        <i class="fas fa-user-check"></i>
                        <span>You are currently being interviewed</span>
                    </div>
                `;
                statusDetails.appendChild(queueStatus);
            } else if (status === 'completed') {
                queueStatus.innerHTML = `
                    <div class="queue-status-message completed">
                        <i class="fas fa-check-circle"></i>
                        <span>Your interview is completed</span>
                    </div>
                `;
                statusDetails.appendChild(queueStatus);
            } else if (status === 'rejected') {
                queueStatus.innerHTML = `
                    <div class="queue-status-message rejected">
                        <i class="fas fa-times-circle"></i>
                        <span>Your application was not selected</span>
                    </div>
                `;
                statusDetails.appendChild(queueStatus);
            }
        }
        
        // Add other status details
        const details = [
            { label: 'Last Updated', value: formatDate(data.status_updated_at || data.statusUpdatedAt) },
            { label: 'Applied On', value: formatDate(data.created_at || data.appliedOn) }
        ];
        
        details.forEach(detail => {
            if (detail.value) {
                const detailItem = document.createElement('div');
                detailItem.className = 'detail-item';
                detailItem.innerHTML = `
                    <span class="detail-label">${detail.label}</span>
                    <div class="detail-value">${detail.value}</div>
                `;
                statusDetails.appendChild(detailItem);
            }
        });
        
        // Set status card style and message
        resultDiv.className = `status-card status-${status}`;
        
        const statusMessages = {
            'approved': 'Your application has been approved!',
            'rejected': 'Your application was not selected.',
            'hold': 'Your application is on hold.',
            'pending': 'Your application is pending review.',
            'completed': 'Your interview is completed.'
        };
        
        statusMessage.textContent = statusMessages[status] || 'Application status';
        statusMessage.parentElement.querySelector('i').className = `fas ${getStatusIcon(status)}`;
        
        // Helper function to get queue message
        function getQueueMessage(position, total) {
            if (position === 1) return 'You are next in line!';
            if (position === 2) return 'Only 1 candidate ahead of you!';
            if (position <= 5) return `Approximately ${position * 10} minutes wait time.`;
            return 'Please wait for your turn. You will be called soon.';
        }
        
        resultDiv.style.display = 'block';
        
    } catch (error) {
        console.error('Error checking status:', error);
        showStatusError(error.message || 'Failed to check application status. Please try again.');
    } finally {
        // Reset button state
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalBtnText;
    }
}

// Helper function to get status icon
function getStatusIcon(status) {
    const icons = {
        'approved': 'fa-check-circle',
        'rejected': 'fa-times-circle',
        'hold': 'fa-pause-circle',
        'pending': 'fa-clock'
    };
    return icons[status] || 'fa-info-circle';
}

// Helper function to show status error
function showStatusError(message) {
    const resultDiv = document.getElementById('statusResult');
    const statusMessage = resultDiv.querySelector('.status-message span');
    
    resultDiv.className = 'status-card status-not-found';
    statusMessage.textContent = message;
    statusMessage.parentElement.querySelector('i').className = 'fas fa-exclamation-circle';
    
    // Clear other fields
    document.getElementById('statusName').textContent = '-';
    document.getElementById('statusRegNo').textContent = '-';
    document.getElementById('statusText').textContent = '-';
    document.getElementById('statusText').className = 'badge';
    document.getElementById('statusUpdated').textContent = '-';
    document.getElementById('appliedOn').textContent = '-';
    
    resultDiv.style.display = 'block';
}

// Show result message
function showResult(message, type) {
    const resultDiv = document.getElementById('result');
    resultDiv.innerHTML = `
        <div class="alert alert-${type}">
            <i class="fas ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i>
            <span>${message}</span>
        </div>
    `;
    resultDiv.style.display = 'block';
    
    // Auto-hide after 5 seconds for success messages
    if (type === 'success') {
        setTimeout(() => {
            resultDiv.style.display = 'none';
            resultDiv.innerHTML = '';
        }, 5000);
    }
}

// Function to update candidate status
async function updateStatus(candidateId, newStatus) {
    const row = document.querySelector(`tr[data-id="${candidateId}"]`);
    if (!row) {
        console.error('Row not found for candidate ID:', candidateId);
        return;
    }

    const statusCell = row.querySelector('.status-cell');
    const actionsCell = row.querySelector('.actions-cell');
    if (!statusCell || !actionsCell) {
        console.error('Status cell or actions cell not found');
        return;
    }

    const currentStatus = row.getAttribute('data-status');
    if (currentStatus === newStatus) {
        console.log(`Status is already ${newStatus}`);
        return;
    }

    if (!confirm(`Are you sure you want to change status from ${currentStatus || 'pending'} to ${newStatus}?`)) {
        return;
    }

    // Show loading state
    const originalStatus = statusCell.innerHTML;
    statusCell.innerHTML = '<span class="status-updating">Updating...</span>';

    try {
        const response = await fetch(`http://localhost:4000/admin/candidates/${candidateId}/status`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ status: newStatus })
        });

        // Check if response is JSON
        const contentType = response.headers.get('content-type');
        let result;
        
        if (contentType && contentType.includes('application/json')) {
            result = await response.json();
        } else {
            const text = await response.text();
            console.warn('Expected JSON but got:', text);
            throw new Error('Server returned an invalid response. Please try again.');
        }
        
        if (!response.ok) {
            throw new Error(result.error || `HTTP error! status: ${response.status}`);
        }

        // Update the UI
        row.setAttribute('data-status', newStatus);
        statusCell.innerHTML = `
            <span class="status-badge status-${newStatus}">
                ${newStatus}
            </span>
        `;
        
        // Update the action buttons
        updateActionButtons(actionsCell, newStatus);
        
        // Show success message
        showStatusMessage(actionsCell, `Status updated to ${newStatus}`, 'success');
        
    } catch (error) {
        console.error('Error updating status:', error);
        statusCell.innerHTML = originalStatus;
        showStatusMessage(actionsCell, `Error: ${error.message}`, 'error');
    }
}

// Helper function to update action buttons based on current status
function updateActionButtons(container, currentStatus) {
    const buttons = container.querySelectorAll('button');
    buttons.forEach(btn => {
        const action = btn.getAttribute('data-action');
        // Enable all buttons except the current status
        btn.disabled = action === currentStatus;
    });
}

// Helper function to show status messages
function showStatusMessage(container, message, type) {
    // Remove any existing messages
    const existingMessage = container.querySelector('.status-message');
    if (existingMessage) {
        existingMessage.remove();
    }

    const messageDiv = document.createElement('div');
    messageDiv.className = `status-message ${type}`;
    messageDiv.textContent = message;
    messageDiv.style.color = type === 'success' ? '#27ae60' : '#e74c3c';
    messageDiv.style.marginTop = '5px';
    
    container.appendChild(messageDiv);
    
    // Remove message after 5 seconds
    setTimeout(() => {
        messageDiv.remove();
    }, 5000);
}

// Function to load candidates in admin view
function displayCandidates(candidates) {
    const tableBody = document.getElementById('candidatesTableBody');
    if (!tableBody) {
        console.error('Table body not found. Looking for element with ID: candidatesTableBody');
        return;
    }
    
    if (!candidates || candidates.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="11" style="text-align: center;">No candidates found</td></tr>';
        return;
    }
    
    tableBody.innerHTML = ''; // Clear any existing content
    
    // Log the candidates data for debugging
    console.log('Candidates data:', candidates);
    
    candidates.forEach(candidate => {
        const row = document.createElement('tr');
        row.setAttribute('data-id', candidate.id);
        row.setAttribute('data-status', candidate.status || 'pending');
        
        // Format dates
        const formatDate = (dateString) => {
            if (!dateString) return 'N/A';
            try {
                const date = new Date(dateString);
                return date.toLocaleString();
            } catch (e) {
                console.error('Error formatting date:', dateString, e);
                return 'N/A';
            }
        };
        
        // Create status badge
        const status = (candidate.status || 'pending').toLowerCase();
        const statusBadge = `
            <span class="status-badge status-${status}">
                ${status}
            </span>
        `;
        
        // Create action buttons
        let actionButtons = '';
        if (status === 'pending' || status === 'hold') {
            actionButtons = `
                <div class="action-buttons">
                    <button class="action-btn approve-btn" 
                            data-action="approved"
                            onclick="updateStatus(${candidate.id}, 'approved')"
                            ${candidate.status === 'approved' ? 'disabled' : ''}>
                        Approve
                    </button>
                    <button class="action-btn hold-btn" 
                            data-action="hold"
                            onclick="updateStatus(${candidate.id}, 'hold')"
                            ${candidate.status === 'hold' ? 'disabled' : ''}>
                        Hold
                    </button>
                    <button class="action-btn reject-btn" 
                            data-action="rejected"
                            onclick="updateStatus(${candidate.id}, 'rejected')"
                            ${candidate.status === 'rejected' ? 'disabled' : ''}>
                        Reject
                    </button>
                </div>
            `;
        } else {
            actionButtons = '<span class="no-actions">No actions available</span>';
        }
        
        // Create file links
        const createFileLink = (path, text) => {
            if (!path) return '<span class="no-file">N/A</span>';
            // Make sure the path starts with a slash
            const filePath = path.startsWith('/') ? path : `/${path}`;
            return `<a href="${filePath}" target="_blank" class="file-link">${text}</a>`;
        };
        
        // Get queue position if available
        const queueInfo = candidate.queue_position ? 
            `<div class="queue-info">Position: ${candidate.queue_position}</div>` : '';
        
        try {
            row.innerHTML = `
                <td>${candidate.registration_number || 'N/A'}</td>
                <td>${candidate.name || 'N/A'}</td>
                <td><a href="mailto:${candidate.email}" class="email-link">${candidate.email || 'N/A'}</a></td>
                <td>${candidate.phone || 'N/A'}</td>
                <td>${candidate.course || 'N/A'}</td>
                <td>${candidate.position || 'N/A'}</td>
                <td class="status-cell">
                    ${statusBadge}
                    ${queueInfo}
                </td>
                <td>${createFileLink(candidate.resumePath || candidate.resume_path, 'View Resume')}</td>
                <td>${createFileLink(candidate.photoPath || candidate.photo_path, 'View Photo')}</td>
                <td>${formatDate(candidate.createdAt || candidate.created_at)}</td>
                <td class="actions-cell">${actionButtons}</td>
            `;
            
            tableBody.appendChild(row);
        } catch (error) {
            console.error('Error rendering candidate row:', candidate, error);
        }
    });
}

// Make the function globally available
window.loadCandidates = function loadCandidates() {
    console.log('loadCandidates called');
    const tableBody = document.getElementById('candidatesTableBody');
    if (!tableBody) {
        console.error('Table body not found. Looking for element with ID: candidatesTableBody');
        return; // Skip if not on admin page
    }
    
    // Show loading state
    tableBody.innerHTML = '<tr><td colspan="11" style="text-align: center;">Loading candidates...</td></tr>';
    
    const apiUrl = 'http://localhost:4000/admin/candidates';
    console.log('Fetching candidates from:', apiUrl);
    
    fetch(apiUrl)
        .then(response => {
            console.log('Response status:', response.status);
            if (!response.ok) {
                return response.text().then(text => {
                    console.error('Error response:', text);
                    throw new Error(`Network response was not ok: ${response.status} ${response.statusText}`);
                });
            }
            return response.json().then(data => {
                console.log('Received candidates data:', data);
                return data;
            });
        })
        .then(candidates => {
            console.log('Processing candidates:', candidates);
            if (!Array.isArray(candidates)) {
                console.error('Invalid candidates data format:', candidates);
                throw new Error('Expected an array of candidates but got: ' + typeof candidates);
            }
            if (candidates.length === 0) {
                console.log('No candidates found in the database');
            } else {
                console.log(`Found ${candidates.length} candidates`);
            }
            displayCandidates(candidates);
        })
        .catch(error => {
            console.error('Error in loadCandidates:', error);
            const errorMessage = error.message || 'Failed to load candidates';
            console.error('Error details:', errorMessage);
            
            const tableBody = document.getElementById('candidatesTableBody');
            if (tableBody) {
                tableBody.innerHTML = `
                    <tr>
                        <td colspan="11" class="error">
                            Error: ${errorMessage}
                            <div style="margin-top: 10px; color: #666;">
                                Please check the console for more details.
                            </div>
                        </td>
                    </tr>`;
            }
            
            // Also log to the page for visibility
            const errorDiv = document.createElement('div');
            errorDiv.style.color = 'red';
            errorDiv.style.padding = '10px';
            errorDiv.style.margin = '10px 0';
            errorDiv.style.border = '1px solid #ffcccc';
            errorDiv.style.borderRadius = '4px';
            errorDiv.style.backgroundColor = '#fff0f0';
            errorDiv.innerHTML = `
                <strong>Error loading candidates:</strong> ${errorMessage}<br>
                <small>Check browser console for details.</small>
            `;
            document.body.prepend(errorDiv);
        });
}

// Search functionality
window.searchCandidates = function() {
    const searchTerm = document.getElementById('searchInput').value.trim().toLowerCase();
    if (!searchTerm) return;
    
    const tableBody = document.getElementById('tableBody');
    if (tableBody) {
        tableBody.innerHTML = '<tr><td colspan="11" style="text-align: center;">Searching...</td></tr>';
    }
    
    fetch('http://localhost:4000/admin/candidates')
        .then(response => {
            if (!response.ok) {
                throw new Error('Network response was not ok');
            }
            return response.json();
        })
        .then(candidates => {
            if (!Array.isArray(candidates)) {
                throw new Error('Invalid data format received from server');
            }
            
            const filteredCandidates = candidates.filter(candidate => {
                // Handle potential undefined values
                const id = candidate.id ? candidate.id.toString() : '';
                const name = candidate.name ? candidate.name.toLowerCase() : '';
                const email = candidate.email ? candidate.email.toLowerCase() : '';
                const regNo = candidate.registration_number ? candidate.registration_number.toString() : '';
                
                return id.includes(searchTerm) ||
                       name.includes(searchTerm) ||
                       email.includes(searchTerm) ||
                       regNo.includes(searchTerm);
            });
            
            displayCandidates(filteredCandidates);
            const resetBtn = document.getElementById('resetSearchBtn');
            if (resetBtn) resetBtn.style.display = 'inline-flex';
        })
        .catch(error => {
            console.error('Error searching candidates:', error);
            if (tableBody) {
                tableBody.innerHTML = `
                    <tr>
                        <td colspan="11" class="error">
                            Error: ${error.message || 'Failed to search candidates'}
                        </td>
                    </tr>`;
            }
        });
}

// Reset search and show all candidates
window.resetSearch = function() {
    const searchInput = document.getElementById('searchInput');
    const resetBtn = document.getElementById('resetSearchBtn');
    
    if (searchInput) searchInput.value = '';
    if (resetBtn) resetBtn.style.display = 'none';
    
    loadCandidates();
}

// Initialize event listeners when the page loads
document.addEventListener('DOMContentLoaded', function() {
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.addEventListener('keyup', function(event) {
            if (event.key === 'Enter') {
                searchCandidates();
            }
        });
    }
});
