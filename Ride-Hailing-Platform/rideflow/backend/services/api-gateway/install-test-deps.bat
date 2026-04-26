@echo off
REM Script to install test dependencies for API Gateway

echo Installing test dependencies for API Gateway...
echo.

npm install --save-dev supertest@^6.3.3 @types/supertest@^6.0.2

echo.
echo Test dependencies installed successfully!
echo.
echo You can now run tests with:
echo   npm test              # Run all tests
echo   npm run test:watch    # Run tests in watch mode
echo   npm run test:coverage # Run tests with coverage
echo.

pause
