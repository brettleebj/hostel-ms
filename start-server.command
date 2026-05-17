#!/bin/zsh
# One-click HTTP server for Hostel Management App
# Fixes file:// CORS/module loading errors.

cd "/Users/brettlee/Desktop/hostel-management-app"
PORT=8000
URL="http://localhost:${PORT}/login.html"

echo "Starting local server for Hostel Management App..."
echo "Open this URL in your browser:"
echo "${URL}"
echo ""
echo "Important: do not open HTML files with file://"
echo "Press Ctrl+C to stop the server."
echo ""

# Python's built-in HTTP server serves .js files with the correct MIME type.
python3 -m http.server "${PORT}"
