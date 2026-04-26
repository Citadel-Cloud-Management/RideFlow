# ===========================================
# RideFlow Enhanced CDN Module
# CloudFront distributions for frontend apps
# and API with multi-tenant support, OAC,
# managed cache policies, and WAF integration
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "cdn-enhanced"
    Environment = var.environment
    ManagedBy   = "terraform"
  })

  s3_origin_id  = "S3-${aws_s3_bucket.frontend.id}"
  alb_origin_id = "ALB-API"

  frontend_aliases = distinct(concat(
    [var.domain_name],
    var.tenant_subdomains,
    var.additional_frontend_aliases
  ))

  api_aliases = var.api_domain_name != "" ? [var.api_domain_name] : []

  price_class = var.environment == "prod" ? "PriceClass_All" : "PriceClass_100"
}

data "aws_caller_identity" "current" {}

# ===========================================
# KMS KEY (optional encryption for S3)
# ===========================================

resource "aws_kms_key" "cdn" {
  count = var.enable_kms_encryption && var.kms_key_arn == "" ? 1 : 0

  description             = "KMS key for ${var.resource_prefix} CDN S3 bucket"
  deletion_window_in_days = 30
  enable_key_rotation     = true

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "EnableIAMUserPermissions"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "kms:*"
        Resource = "*"
      },
      {
        Sid    = "AllowCloudFrontDecrypt"
        Effect = "Allow"
        Principal = {
          Service = "cloudfront.amazonaws.com"
        }
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey*"
        ]
        Resource = "*"
      }
    ]
  })

  tags = local.default_tags
}

resource "aws_kms_alias" "cdn" {
  count         = var.enable_kms_encryption && var.kms_key_arn == "" ? 1 : 0
  name          = "alias/${var.resource_prefix}-cdn-enhanced"
  target_key_id = aws_kms_key.cdn[0].key_id
}

locals {
  kms_key_arn = var.enable_kms_encryption ? (var.kms_key_arn != "" ? var.kms_key_arn : aws_kms_key.cdn[0].arn) : null
}

# ===========================================
# S3 BUCKET — Frontend Static Assets
# ===========================================

resource "aws_s3_bucket" "frontend" {
  bucket = "${var.resource_prefix}-frontend-${data.aws_caller_identity.current.account_id}"
  tags   = local.default_tags
}

resource "aws_s3_bucket_versioning" "frontend" {
  bucket = aws_s3_bucket.frontend.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "frontend" {
  bucket = aws_s3_bucket.frontend.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = var.enable_kms_encryption ? "aws:kms" : "AES256"
      kms_master_key_id = local.kms_key_arn
    }
    bucket_key_enabled = var.enable_kms_encryption
  }
}

resource "aws_s3_bucket_public_access_block" "frontend" {
  bucket                  = aws_s3_bucket.frontend.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_cors_configuration" "frontend" {
  bucket = aws_s3_bucket.frontend.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["GET", "HEAD"]
    allowed_origins = ["https://${var.domain_name}", "https://*.${var.domain_name}"]
    expose_headers  = ["ETag"]
    max_age_seconds = 3600
  }
}

# ===========================================
# S3 BUCKET — CloudFront Access Logs
# ===========================================

resource "aws_s3_bucket" "logs" {
  count = var.enable_access_logging ? 1 : 0

  bucket = "${var.resource_prefix}-cdn-logs-${data.aws_caller_identity.current.account_id}"
  tags   = local.default_tags
}

resource "aws_s3_bucket_lifecycle_configuration" "logs" {
  count = var.enable_access_logging ? 1 : 0

  bucket = aws_s3_bucket.logs[0].id

  rule {
    id     = "expire-logs"
    status = "Enabled"

    expiration {
      days = var.log_retention_days
    }

    transition {
      days          = 30
      storage_class = "STANDARD_IA"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "logs" {
  count = var.enable_access_logging ? 1 : 0

  bucket                  = aws_s3_bucket.logs[0].id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "logs" {
  count = var.enable_access_logging ? 1 : 0

  bucket = aws_s3_bucket.logs[0].id
  rule {
    object_ownership = "BucketOwnerPreferred"
  }
}

resource "aws_s3_bucket_acl" "logs" {
  count = var.enable_access_logging ? 1 : 0

  bucket = aws_s3_bucket.logs[0].id
  acl    = "log-delivery-write"

  depends_on = [aws_s3_bucket_ownership_controls.logs[0]]
}

# ===========================================
# ORIGIN ACCESS CONTROL
# ===========================================

resource "aws_cloudfront_origin_access_control" "frontend" {
  name                              = "${var.resource_prefix}-frontend-oac"
  description                       = "OAC for ${var.resource_prefix} frontend apps"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# ===========================================
# S3 BUCKET POLICY — CloudFront OAC
# ===========================================

resource "aws_s3_bucket_policy" "frontend" {
  bucket = aws_s3_bucket.frontend.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "AllowCloudFrontOAC"
      Effect    = "Allow"
      Principal = { Service = "cloudfront.amazonaws.com" }
      Action    = "s3:GetObject"
      Resource  = "${aws_s3_bucket.frontend.arn}/*"
      Condition = {
        StringEquals = {
          "AWS:SourceArn" = aws_cloudfront_distribution.frontend.arn
        }
      }
    }]
  })
}

# ===========================================
# CACHE POLICIES
# ===========================================

resource "aws_cloudfront_cache_policy" "static_assets" {
  name        = "${var.resource_prefix}-static-assets"
  comment     = "Cache policy for static assets with long TTL"
  default_ttl = 86400
  max_ttl     = 31536000
  min_ttl     = 0

  parameters_in_cache_key_and_forwarded_to_origin {
    cookies_config {
      cookie_behavior = "none"
    }
    headers_config {
      header_behavior = "none"
    }
    query_strings_config {
      query_string_behavior = "none"
    }
    enable_accept_encoding_gzip   = true
    enable_accept_encoding_brotli = true
  }
}

# ===========================================
# RESPONSE HEADERS POLICY
# ===========================================

resource "aws_cloudfront_response_headers_policy" "security" {
  name    = "${var.resource_prefix}-security-headers"
  comment = "Security headers for RideFlow frontend"

  security_headers_config {
    content_type_options {
      override = true
    }

    frame_options {
      frame_option = "DENY"
      override     = true
    }

    referrer_policy {
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }

    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = true
      preload                    = true
      override                   = true
    }

    xss_protection {
      mode_block = true
      protection = true
      override   = true
    }

    content_security_policy {
      content_security_policy = var.content_security_policy
      override                = true
    }
  }

  custom_headers_config {
    items {
      header   = "Permissions-Policy"
      value    = var.permissions_policy
      override = true
    }
  }
}

# ===========================================
# CLOUDFRONT FUNCTION — SPA Routing
# ===========================================

resource "aws_cloudfront_function" "spa_rewrite" {
  name    = "${var.resource_prefix}-spa-rewrite"
  runtime = "cloudfront-js-2.0"
  comment = "Rewrite non-file requests to index.html for SPA routing"
  publish = true
  code    = <<-EOF
    function handler(event) {
      var request = event.request;
      var uri = request.uri;

      // If the URI has a file extension, serve the file directly
      if (uri.includes('.')) {
        return request;
      }

      // For SPA routes, rewrite to index.html
      request.uri = '/index.html';
      return request;
    }
  EOF
}

# ===========================================
# CLOUDFRONT DISTRIBUTION — Frontend
# ===========================================

resource "aws_cloudfront_distribution" "frontend" {
  enabled             = true
  is_ipv6_enabled     = true
  comment             = "RideFlow ${var.environment} frontend distribution"
  default_root_object = "index.html"
  price_class         = local.price_class
  http_version        = "http2and3"
  aliases             = var.acm_certificate_arn != "" ? local.frontend_aliases : []
  web_acl_id          = var.waf_web_acl_arn

  # S3 origin for static frontend assets
  origin {
    domain_name              = aws_s3_bucket.frontend.bucket_regional_domain_name
    origin_id                = local.s3_origin_id
    origin_access_control_id = aws_cloudfront_origin_access_control.frontend.id
  }

  # Default behavior: serve frontend SPA
  default_cache_behavior {
    allowed_methods  = ["GET", "HEAD", "OPTIONS"]
    cached_methods   = ["GET", "HEAD"]
    target_origin_id = local.s3_origin_id

    cache_policy_id            = aws_cloudfront_cache_policy.static_assets.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id
    viewer_protocol_policy     = "redirect-to-https"
    compress                   = true

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.spa_rewrite.arn
    }
  }

  # Cache behavior for hashed static assets (long cache)
  ordered_cache_behavior {
    path_pattern     = "/assets/*"
    allowed_methods  = ["GET", "HEAD"]
    cached_methods   = ["GET", "HEAD"]
    target_origin_id = local.s3_origin_id

    cache_policy_id            = aws_cloudfront_cache_policy.static_assets.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id
    viewer_protocol_policy     = "redirect-to-https"
    compress                   = true
  }

  # SPA error handling: serve index.html for 403/404
  custom_error_response {
    error_code            = 403
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 10
  }

  custom_error_response {
    error_code            = 404
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 10
  }

  restrictions {
    geo_restriction {
      restriction_type = length(var.geo_restriction_locations) > 0 ? var.geo_restriction_type : "none"
      locations        = var.geo_restriction_locations
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = var.acm_certificate_arn == ""
    acm_certificate_arn            = var.acm_certificate_arn != "" ? var.acm_certificate_arn : null
    ssl_support_method             = var.acm_certificate_arn != "" ? "sni-only" : null
    minimum_protocol_version       = "TLSv1.2_2021"
  }

  dynamic "logging_config" {
    for_each = var.enable_access_logging ? [1] : []
    content {
      include_cookies = false
      bucket          = aws_s3_bucket.logs[0].bucket_domain_name
      prefix          = "frontend/"
    }
  }

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-frontend-cdn"
  })
}

# ===========================================
# CLOUDFRONT DISTRIBUTION — API
# ===========================================

resource "aws_cloudfront_distribution" "api" {
  count = var.create_api_distribution ? 1 : 0

  enabled         = true
  is_ipv6_enabled = true
  comment         = "RideFlow ${var.environment} API distribution"
  price_class     = local.price_class
  http_version    = "http2and3"
  aliases         = var.acm_certificate_arn != "" ? local.api_aliases : []
  web_acl_id      = var.waf_web_acl_arn

  # ALB origin
  origin {
    domain_name = var.alb_dns_name
    origin_id   = local.alb_origin_id

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
      origin_keepalive_timeout = 60
      origin_read_timeout      = 60
    }

    dynamic "custom_header" {
      for_each = var.origin_custom_headers
      content {
        name  = custom_header.value.name
        value = custom_header.value.value
      }
    }
  }

  default_cache_behavior {
    allowed_methods  = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
    cached_methods   = ["GET", "HEAD"]
    target_origin_id = local.alb_origin_id

    # CachingDisabled managed policy
    cache_policy_id          = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad"
    # AllViewerExceptHostHeader managed policy
    origin_request_policy_id = "b689b0a8-53d0-40ab-baf2-68738e2966ac"

    viewer_protocol_policy = "https-only"
    compress               = true
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = var.acm_certificate_arn == ""
    acm_certificate_arn            = var.acm_certificate_arn != "" ? var.acm_certificate_arn : null
    ssl_support_method             = var.acm_certificate_arn != "" ? "sni-only" : null
    minimum_protocol_version       = "TLSv1.2_2021"
  }

  dynamic "logging_config" {
    for_each = var.enable_access_logging ? [1] : []
    content {
      include_cookies = false
      bucket          = aws_s3_bucket.logs[0].bucket_domain_name
      prefix          = "api/"
    }
  }

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-api-cdn"
  })
}

# ===========================================
# CLOUDWATCH ALARMS
# ===========================================

resource "aws_cloudwatch_metric_alarm" "frontend_5xx" {
  count = var.alarm_sns_topic_arn != "" ? 1 : 0

  alarm_name          = "${var.resource_prefix}-frontend-cdn-5xx"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "5xxErrorRate"
  namespace           = "AWS/CloudFront"
  period              = 300
  statistic           = "Average"
  threshold           = 5
  alarm_description   = "Frontend CloudFront 5xx error rate exceeded 5%"
  treat_missing_data  = "notBreaching"

  dimensions = {
    DistributionId = aws_cloudfront_distribution.frontend.id
    Region         = "Global"
  }

  alarm_actions = [var.alarm_sns_topic_arn]
  ok_actions    = [var.alarm_sns_topic_arn]

  tags = local.default_tags
}

resource "aws_cloudwatch_metric_alarm" "api_5xx" {
  count = var.create_api_distribution && var.alarm_sns_topic_arn != "" ? 1 : 0

  alarm_name          = "${var.resource_prefix}-api-cdn-5xx"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "5xxErrorRate"
  namespace           = "AWS/CloudFront"
  period              = 300
  statistic           = "Average"
  threshold           = 5
  alarm_description   = "API CloudFront 5xx error rate exceeded 5%"
  treat_missing_data  = "notBreaching"

  dimensions = {
    DistributionId = aws_cloudfront_distribution.api[0].id
    Region         = "Global"
  }

  alarm_actions = [var.alarm_sns_topic_arn]
  ok_actions    = [var.alarm_sns_topic_arn]

  tags = local.default_tags
}
