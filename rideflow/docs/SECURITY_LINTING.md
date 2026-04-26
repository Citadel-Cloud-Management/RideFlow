# Security Linting Guide

## Overview

RideFlow uses `eslint-plugin-security` for static security analysis to identify potential security vulnerabilities in our codebase before they reach production.

## Running Security Checks

### Standard Check

Run the standard security linting across the entire codebase:

```bash
pnpm lint:security
```

This command will check all TypeScript and TSX files against security rules and report any violations.

### Auto-Fix Minor Issues

Some security issues can be automatically fixed:

```bash
pnpm lint:security:fix
```

**Note:** Not all security issues can be auto-fixed. Manual review and fixes are often required.

### Strict Audit Mode

For comprehensive security audits (all rules set to error level):

```bash
pnpm eslint --config .eslintrc.security.js .
```

Use this mode for:
- Pre-release security audits
- Compliance reviews
- Security-focused code reviews

## Security Rules Enabled

### Critical Rules (Error Level)

#### `security/detect-unsafe-regex`
- **Severity:** Error
- **Detects:** Regular expressions vulnerable to ReDoS (Regular Expression Denial of Service)
- **Impact:** Can cause application crashes through CPU exhaustion
- **Example:**
  ```javascript
  // Bad
  const regex = /^(a+)+$/;

  // Good
  const regex = /^a+$/;
  ```

#### `security/detect-buffer-noassert`
- **Severity:** Error
- **Detects:** Use of Buffer with `noAssert` flag
- **Impact:** Can lead to buffer overflow vulnerabilities
- **Example:**
  ```javascript
  // Bad
  buf.writeUInt32LE(value, 0, true);

  // Good
  buf.writeUInt32LE(value, 0);
  ```

#### `security/detect-eval-with-expression`
- **Severity:** Error
- **Detects:** Use of `eval()` with dynamic expressions
- **Impact:** Code injection vulnerabilities
- **Example:**
  ```javascript
  // Bad
  eval(userInput);

  // Good
  JSON.parse(userInput);
  ```

#### `security/detect-disable-mustache-escape`
- **Severity:** Error
- **Detects:** Disabling Mustache/Handlebars escaping
- **Impact:** XSS (Cross-Site Scripting) vulnerabilities
- **Example:**
  ```javascript
  // Bad
  {{{ unescapedContent }}}

  // Good
  {{ escapedContent }}
  ```

#### `security/detect-no-csrf-before-method-override`
- **Severity:** Error
- **Detects:** Method override before CSRF protection
- **Impact:** CSRF bypass vulnerabilities
- **Example:**
  ```javascript
  // Bad
  app.use(methodOverride());
  app.use(csrf());

  // Good
  app.use(csrf());
  app.use(methodOverride());
  ```

#### `security/detect-pseudoRandomBytes`
- **Severity:** Error
- **Detects:** Use of non-cryptographically secure random generators
- **Impact:** Predictable tokens, session IDs, or cryptographic keys
- **Example:**
  ```javascript
  // Bad
  const token = crypto.pseudoRandomBytes(32);

  // Good
  const token = crypto.randomBytes(32);
  ```

#### `security/detect-bidi-characters`
- **Severity:** Error
- **Detects:** Bi-directional Unicode characters that can hide malicious code
- **Impact:** Trojan source attacks
- **Example:**
  ```javascript
  // Bad - Contains invisible bidi characters
  const isAdmin = false; /* RLO character */ true;

  // Good
  const isAdmin = false;
  ```

### Warning Level Rules

#### `security/detect-object-injection`
- **Severity:** Warning
- **Detects:** Dynamic property access that could lead to prototype pollution
- **Impact:** Prototype pollution, property injection
- **Example:**
  ```javascript
  // Warning
  const value = obj[userInput];

  // Safer
  if (Object.hasOwnProperty.call(obj, userInput)) {
    const value = obj[userInput];
  }
  ```

#### `security/detect-non-literal-regexp`
- **Severity:** Warning
- **Detects:** RegExp created from variables
- **Impact:** Potential ReDoS if input is user-controlled
- **Example:**
  ```javascript
  // Warning
  const regex = new RegExp(userPattern);

  // Better
  const regex = /^fixed-pattern$/;
  ```

#### `security/detect-child-process`
- **Severity:** Warning
- **Detects:** Use of child_process module
- **Impact:** Command injection if user input is involved
- **Example:**
  ```javascript
  // Warning
  exec(`ls ${userInput}`);

  // Safer
  execFile('ls', [userInput]);
  ```

#### `security/detect-non-literal-fs-filename`
- **Severity:** Warning
- **Detects:** File system operations with dynamic paths
- **Impact:** Path traversal attacks
- **Example:**
  ```javascript
  // Warning
  fs.readFile(userPath);

  // Safer
  const safePath = path.join(baseDir, path.basename(userPath));
  fs.readFile(safePath);
  ```

#### `security/detect-non-literal-require`
- **Severity:** Warning
- **Detects:** Dynamic require() calls
- **Impact:** Arbitrary code execution
- **Example:**
  ```javascript
  // Warning
  require(userModule);

  // Better
  const allowedModules = { 'module1': module1 };
  const mod = allowedModules[userModule];
  ```

#### `security/detect-possible-timing-attacks`
- **Severity:** Warning
- **Detects:** String comparisons that could leak information through timing
- **Impact:** Authentication bypass through timing analysis
- **Example:**
  ```javascript
  // Warning
  if (userToken === storedToken) { }

  // Safer
  const crypto = require('crypto');
  if (crypto.timingSafeEqual(Buffer.from(userToken), Buffer.from(storedToken))) { }
  ```

## Handling False Positives

### Disabling Rules for Specific Lines

When you have a legitimate use case that triggers a warning:

```javascript
// eslint-disable-next-line security/detect-object-injection
const value = obj[dynamicKey];
```

### Disabling Rules for a Block

```javascript
/* eslint-disable security/detect-non-literal-fs-filename */
function readConfigFiles(configDir) {
  const files = fs.readdirSync(configDir);
  // ... safe operations ...
}
/* eslint-enable security/detect-non-literal-fs-filename */
```

### Important Guidelines for Disabling Rules

1. **Always add a comment** explaining why the rule is disabled
2. **Use the most specific disable** (line-level > block-level > file-level)
3. **Document the safety measures** taken to prevent the vulnerability
4. **Get security review** for any disabled error-level rules

Example:

```javascript
// Safe: configDir is validated against allowlist before this function is called
// and all files in this directory are owned by the application
/* eslint-disable security/detect-non-literal-fs-filename */
function loadConfigFiles(configDir) {
  return fs.readdirSync(configDir);
}
/* eslint-enable security/detect-non-literal-fs-filename */
```

## CI/CD Integration

Security linting is integrated into our CI pipeline:

```yaml
- name: Security Lint
  run: pnpm lint:security
  continue-on-error: false
```

**All security violations must be fixed before merging to main.**

## Best Practices

### 1. Run Security Checks Before Commits

Add security linting to your pre-commit workflow:

```bash
pnpm lint:security
```

### 2. Regular Security Audits

Run the strict configuration monthly:

```bash
pnpm eslint --config .eslintrc.security.js .
```

### 3. Keep Dependencies Updated

```bash
pnpm update eslint-plugin-security
```

### 4. Review New Rules

When updating eslint-plugin-security, review new rules and add them to the configuration.

### 5. Security Training

- Familiarize team members with common vulnerabilities
- Review the OWASP Top 10
- Understand why each rule exists

## Common Vulnerability Patterns to Avoid

### 1. SQL Injection

```javascript
// Bad
db.query(`SELECT * FROM users WHERE id = ${userId}`);

// Good
db.query('SELECT * FROM users WHERE id = ?', [userId]);
```

### 2. Command Injection

```javascript
// Bad
exec(`convert ${userFile} output.png`);

// Good
execFile('convert', [userFile, 'output.png']);
```

### 3. Path Traversal

```javascript
// Bad
const filePath = `/uploads/${req.params.filename}`;

// Good
const filePath = path.join('/uploads', path.basename(req.params.filename));
```

### 4. XSS Prevention

```javascript
// Bad
res.send(`<div>${userInput}</div>`);

// Good
res.send(`<div>${escapeHtml(userInput)}</div>`);
```

## Resources

- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
- [eslint-plugin-security Documentation](https://github.com/eslint-community/eslint-plugin-security)
- [Node.js Security Best Practices](https://nodejs.org/en/docs/guides/security/)
- [OWASP Node.js Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Nodejs_Security_Cheat_Sheet.html)

## Support

For questions about security linting:

1. Check this documentation
2. Review the eslint-plugin-security repository
3. Consult with the security team
4. Create an issue in the project repository

## Changelog

### v1.0.0 (2025-12-02)
- Initial implementation of eslint-plugin-security
- Configured 13 security rules
- Added documentation and CI integration
