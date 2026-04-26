BEGIN { in_reset = 0; skip_reset = 0; }

# When we find the password reset endpoint
/^router\.post\($/ {
    getline
    if ($0 ~ /password\/reset/) {
        in_reset = 1
        skip_reset = 1
        print "router.post("
        print "  '/password/reset',"
        print "  authRateLimiter,"
        print "  validateRequest(passwordResetRequestSchema),"
        print "  async (req: Request, res: Response, next: NextFunction) => {"
        print "    try {"
        print "      const { email } = req.body;"
        print ""
        print "      const result = await passwordResetService.requestPasswordReset(email);"
        print ""
        print "      res.json({"
        print "        success: true,"
        print "        data: {"
        print "          message: result.message,"
        print "        },"
        print "      });"
        print "    } catch (error) {"
        print "      next(error);"
        print "    }"
        print "  }"
        print ");"
        next
    } else {
        print "router.post("
        print $0
    }
}

# Skip the old password reset implementation
skip_reset == 1 && /^\);$/ {
    skip_reset = 0
    in_reset = 0
    print ""
    print "/**"
    print " * POST /auth/password/reset/verify"
    print " * Verify password reset token is valid"
    print " */"
    print "router.post("
    print "  '/password/reset/verify',"
    print "  authRateLimiter,"
    print "  validateRequest(passwordResetVerifySchema),"
    print "  async (req: Request, res: Response, next: NextFunction) => {"
    print "    try {"
    print "      const { token } = req.body;"
    print ""
    print "      const result = await passwordResetService.validateResetToken(token);"
    print ""
    print "      res.json({"
    print "        success: true,"
    print "        data: {"
    print "          valid: result.valid,"
    print "          email: result.email,"
    print "        },"
    print "      });"
    print "    } catch (error) {"
    print "      next(error);"
    print "    }"
    print "  }"
    print ");"
    print ""
    print "/**"
    print " * POST /auth/password/reset/confirm"
    print " * Confirm password reset with token and new password"
    print " */"
    print "router.post("
    print "  '/password/reset/confirm',"
    print "  authRateLimiter,"
    print "  validateRequest(passwordResetConfirmSchema),"
    print "  async (req: Request, res: Response, next: NextFunction) => {"
    print "    try {"
    print "      const { token, newPassword } = req.body;"
    print ""
    print "      const result = await passwordResetService.resetPassword(token, newPassword);"
    print ""
    print "      res.json({"
    print "        success: true,"
    print "        data: {"
    print "          message: result.message,"
    print "        },"
    print "      });"
    print "    } catch (error) {"
    print "      next(error);"
    print "    }"
    print "  }"
    print ");"
    next
}

skip_reset == 1 { next }

{ print }
