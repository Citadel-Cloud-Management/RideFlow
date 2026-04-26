#!/usr/bin/env python3

# Read the file
with open('routes.ts', 'r', encoding='utf-8') as f:
    lines = f.readlines()

# Find and replace the password reset endpoint
in_password_reset = False
start_line = -1
end_line = -1
brace_count = 0
paren_count = 0

for i, line in enumerate(lines):
    if "'/password/reset'," in line and start_line == -1:
        # Found the start, go back to find router.post
        for j in range(i-1, max(0, i-10), -1):
            if 'router.post(' in lines[j]:
                start_line = j
                break
        in_password_reset = True
        continue
    
    if in_password_reset:
        brace_count += line.count('{') - line.count('}')
        paren_count += line.count('(') - line.count(')')
        if brace_count == 0 and paren_count == 0 and ');' in line:
            end_line = i
            break

if start_line >= 0 and end_line >= 0:
    # Create the new password reset endpoint with proper implementation
    new_endpoint = '''router.post(
  '/password/reset',
  authRateLimiter,
  validateRequest(passwordResetRequestSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email } = req.body;

      const result = await passwordResetService.requestPasswordReset(email);

      res.json({
        success: true,
        data: {
          message: result.message,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/password/reset/verify
 * Verify password reset token is valid
 */
router.post(
  '/password/reset/verify',
  authRateLimiter,
  validateRequest(passwordResetVerifySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { token } = req.body;

      const result = await passwordResetService.validateResetToken(token);

      res.json({
        success: true,
        data: {
          valid: result.valid,
          email: result.email,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/password/reset/confirm
 * Confirm password reset with token and new password
 */
router.post(
  '/password/reset/confirm',
  authRateLimiter,
  validateRequest(passwordResetConfirmSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { token, newPassword } = req.body;

      const result = await passwordResetService.resetPassword(token, newPassword);

      res.json({
        success: true,
        data: {
          message: result.message,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);
'''
    
    # Preserve the comment before router.post
    comment_start = start_line
    for j in range(start_line-1, max(0, start_line-5), -1):
        if '/**' in lines[j]:
            comment_start = j
            break
    
    # Replace the old code with new code
    new_lines = lines[:comment_start] + ['/**\n', ' * POST /auth/password/reset\n', ' * Request password reset\n', ' */\n'] + [new_endpoint + '\n'] + lines[end_line+1:]
    
    # Write back
    with open('routes.ts', 'w', encoding='utf-8') as f:
        f.writelines(new_lines)
    
    print(f"Successfully updated routes.ts (replaced lines {comment_start}-{end_line})")
else:
    print("Could not find password reset endpoint")
