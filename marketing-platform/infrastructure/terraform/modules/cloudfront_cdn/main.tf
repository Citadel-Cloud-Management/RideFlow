###############################################################################
# CloudFront CDN Module - RideFlow Marketing Platform
# AWS-native CDN distribution with multiple origins and security features
###############################################################################

terraform {
  required_version = ">= 1.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
      configuration_aliases = [aws.us_east_1]
    }
  }
}

###############################################################################
# Data Sources
###############################################################################

# Get current AWS account ID
data "aws_caller_identity" "current" {}

# Get current region
data "aws_region" "current" {}

###############################################################################
# Origin Access Control (OAC) for S3 Origins
###############################################################################

# OAC for Content Bucket
resource "aws_cloudfront_origin_access_control" "content" {
  name                              = "${var.name_prefix}-content-oac"
  description                       = "Origin Access Control for content S3 bucket"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# OAC for Assets Bucket
resource "aws_cloudfront_origin_access_control" "assets" {
  name                              = "${var.name_prefix}-assets-oac"
  description                       = "Origin Access Control for assets S3 bucket"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

###############################################################################
# CloudFront Cache Policies
###############################################################################

# Cache policy for static assets (long TTL)
resource "aws_cloudfront_cache_policy" "assets" {
  name        = "${var.name_prefix}-assets-cache-policy"
  comment     = "Cache policy for static assets with long TTL"
  default_ttl = 86400    # 1 day
  max_ttl     = 31536000 # 1 year
  min_ttl     = 3600     # 1 hour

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

    enable_accept_encoding_brotli = true
    enable_accept_encoding_gzip   = true
  }
}

# Cache policy for content (medium TTL)
resource "aws_cloudfront_cache_policy" "content" {
  name        = "${var.name_prefix}-content-cache-policy"
  comment     = "Cache policy for marketing content with medium TTL"
  default_ttl = 3600   # 1 hour
  max_ttl     = 86400  # 1 day
  min_ttl     = 60     # 1 minute

  parameters_in_cache_key_and_forwarded_to_origin {
    cookies_config {
      cookie_behavior = "none"
    }

    headers_config {
      header_behavior = "none"
    }

    query_strings_config {
      query_string_behavior = "whitelist"
      query_strings {
        items = ["v", "version"]
      }
    }

    enable_accept_encoding_brotli = true
    enable_accept_encoding_gzip   = true
  }
}

# Cache policy for API (no caching by default)
resource "aws_cloudfront_cache_policy" "api" {
  name        = "${var.name_prefix}-api-cache-policy"
  comment     = "Cache policy for API Gateway origin"
  default_ttl = 0
  max_ttl     = 0
  min_ttl     = 0

  parameters_in_cache_key_and_forwarded_to_origin {
    cookies_config {
      cookie_behavior = "all"
    }

    headers_config {
      header_behavior = "whitelist"
      headers {
        items = ["Authorization", "Accept", "Content-Type", "Origin", "X-Api-Key"]
      }
    }

    query_strings_config {
      query_string_behavior = "all"
    }

    enable_accept_encoding_brotli = true
    enable_accept_encoding_gzip   = true
  }
}

###############################################################################
# CloudFront Origin Request Policies
###############################################################################

# Origin request policy for API Gateway
resource "aws_cloudfront_origin_request_policy" "api" {
  name    = "${var.name_prefix}-api-origin-request-policy"
  comment = "Origin request policy for API Gateway"

  cookies_config {
    cookie_behavior = "all"
  }

  headers_config {
    header_behavior = "whitelist"
    headers {
      items = [
        "Accept",
        "Accept-Charset",
        "Accept-Encoding",
        "Accept-Language",
        "Authorization",
        "Content-Type",
        "Origin",
        "Referer",
        "X-Api-Key",
        "X-Forwarded-For"
      ]
    }
  }

  query_strings_config {
    query_string_behavior = "all"
  }
}

# Origin request policy for S3 origins
resource "aws_cloudfront_origin_request_policy" "s3" {
  name    = "${var.name_prefix}-s3-origin-request-policy"
  comment = "Origin request policy for S3 origins"

  cookies_config {
    cookie_behavior = "none"
  }

  headers_config {
    header_behavior = "whitelist"
    headers {
      items = ["Origin", "Access-Control-Request-Headers", "Access-Control-Request-Method"]
    }
  }

  query_strings_config {
    query_string_behavior = "none"
  }
}

###############################################################################
# CloudFront Response Headers Policy
###############################################################################

resource "aws_cloudfront_response_headers_policy" "security" {
  name    = "${var.name_prefix}-security-headers-policy"
  comment = "Security headers policy for marketing platform"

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

  cors_config {
    access_control_allow_credentials = false

    access_control_allow_headers {
      items = ["*"]
    }

    access_control_allow_methods {
      items = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    }

    access_control_allow_origins {
      items = var.cors_allowed_origins
    }

    access_control_expose_headers {
      items = ["ETag", "X-Request-Id"]
    }

    access_control_max_age_sec = 86400
    origin_override            = true
  }
}

###############################################################################
# S3 Bucket for CloudFront Logs
###############################################################################

resource "aws_s3_bucket" "logs" {
  count = var.enable_logging ? 1 : 0

  bucket = "${var.name_prefix}-cloudfront-logs-${data.aws_caller_identity.current.account_id}"

  tags = merge(var.tags, {
    Name    = "${var.name_prefix}-cloudfront-logs"
    Purpose = "CloudFront access logs"
  })
}

resource "aws_s3_bucket_ownership_controls" "logs" {
  count = var.enable_logging ? 1 : 0

  bucket = aws_s3_bucket.logs[0].id

  rule {
    object_ownership = "BucketOwnerPreferred"
  }
}

resource "aws_s3_bucket_acl" "logs" {
  count = var.enable_logging ? 1 : 0

  depends_on = [aws_s3_bucket_ownership_controls.logs]

  bucket = aws_s3_bucket.logs[0].id
  acl    = "private"
}

resource "aws_s3_bucket_public_access_block" "logs" {
  count = var.enable_logging ? 1 : 0

  bucket = aws_s3_bucket.logs[0].id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_lifecycle_configuration" "logs" {
  count = var.enable_logging ? 1 : 0

  bucket = aws_s3_bucket.logs[0].id

  rule {
    id     = "expire-old-logs"
    status = "Enabled"

    transition {
      days          = 30
      storage_class = "STANDARD_IA"
    }

    transition {
      days          = 90
      storage_class = "GLACIER"
    }

    expiration {
      days = var.log_retention_days
    }
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "logs" {
  count = var.enable_logging ? 1 : 0

  bucket = aws_s3_bucket.logs[0].id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
    bucket_key_enabled = true
  }
}

###############################################################################
# CloudFront Distribution
###############################################################################

resource "aws_cloudfront_distribution" "main" {
  enabled             = true
  is_ipv6_enabled     = true
  comment             = "${var.name_prefix} Marketing Platform CDN"
  default_root_object = var.default_root_object
  price_class         = var.price_class
  web_acl_id          = var.web_acl_arn
  http_version        = "http2and3"

  aliases = var.domain_aliases

  # Content S3 Origin (default)
  origin {
    domain_name              = var.content_bucket_domain
    origin_id                = "content-s3"
    origin_access_control_id = aws_cloudfront_origin_access_control.content.id

    origin_shield {
      enabled              = var.enable_origin_shield
      origin_shield_region = var.origin_shield_region != "" ? var.origin_shield_region : data.aws_region.current.name
    }
  }

  # Assets S3 Origin
  origin {
    domain_name              = var.assets_bucket_domain
    origin_id                = "assets-s3"
    origin_access_control_id = aws_cloudfront_origin_access_control.assets.id

    origin_shield {
      enabled              = var.enable_origin_shield
      origin_shield_region = var.origin_shield_region != "" ? var.origin_shield_region : data.aws_region.current.name
    }
  }

  # API Gateway Origin
  dynamic "origin" {
    for_each = var.api_gateway_domain != "" ? [1] : []

    content {
      domain_name = var.api_gateway_domain
      origin_id   = "api-gateway"

      custom_origin_config {
        http_port              = 80
        https_port             = 443
        origin_protocol_policy = "https-only"
        origin_ssl_protocols   = ["TLSv1.2"]
        origin_read_timeout    = 60
      }

      origin_shield {
        enabled              = var.enable_origin_shield
        origin_shield_region = var.origin_shield_region != "" ? var.origin_shield_region : data.aws_region.current.name
      }
    }
  }

  # Default cache behavior (content bucket)
  default_cache_behavior {
    allowed_methods  = ["GET", "HEAD", "OPTIONS"]
    cached_methods   = ["GET", "HEAD"]
    target_origin_id = "content-s3"

    cache_policy_id            = aws_cloudfront_cache_policy.content.id
    origin_request_policy_id   = aws_cloudfront_origin_request_policy.s3.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id

    viewer_protocol_policy = "redirect-to-https"
    compress               = true

    dynamic "function_association" {
      for_each = var.viewer_request_function_arn != "" ? [1] : []

      content {
        event_type   = "viewer-request"
        function_arn = var.viewer_request_function_arn
      }
    }

    dynamic "function_association" {
      for_each = var.viewer_response_function_arn != "" ? [1] : []

      content {
        event_type   = "viewer-response"
        function_arn = var.viewer_response_function_arn
      }
    }
  }

  # Cache behavior for static assets
  ordered_cache_behavior {
    path_pattern     = "/assets/*"
    allowed_methods  = ["GET", "HEAD", "OPTIONS"]
    cached_methods   = ["GET", "HEAD"]
    target_origin_id = "assets-s3"

    cache_policy_id            = aws_cloudfront_cache_policy.assets.id
    origin_request_policy_id   = aws_cloudfront_origin_request_policy.s3.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id

    viewer_protocol_policy = "redirect-to-https"
    compress               = true
  }

  # Cache behavior for images
  ordered_cache_behavior {
    path_pattern     = "/images/*"
    allowed_methods  = ["GET", "HEAD", "OPTIONS"]
    cached_methods   = ["GET", "HEAD"]
    target_origin_id = "assets-s3"

    cache_policy_id            = aws_cloudfront_cache_policy.assets.id
    origin_request_policy_id   = aws_cloudfront_origin_request_policy.s3.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id

    viewer_protocol_policy = "redirect-to-https"
    compress               = true
  }

  # Cache behavior for static files (CSS, JS, fonts)
  ordered_cache_behavior {
    path_pattern     = "/static/*"
    allowed_methods  = ["GET", "HEAD", "OPTIONS"]
    cached_methods   = ["GET", "HEAD"]
    target_origin_id = "assets-s3"

    cache_policy_id            = aws_cloudfront_cache_policy.assets.id
    origin_request_policy_id   = aws_cloudfront_origin_request_policy.s3.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id

    viewer_protocol_policy = "redirect-to-https"
    compress               = true
  }

  # Cache behavior for API Gateway
  dynamic "ordered_cache_behavior" {
    for_each = var.api_gateway_domain != "" ? [1] : []

    content {
      path_pattern     = "/api/*"
      allowed_methods  = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
      cached_methods   = ["GET", "HEAD"]
      target_origin_id = "api-gateway"

      cache_policy_id            = aws_cloudfront_cache_policy.api.id
      origin_request_policy_id   = aws_cloudfront_origin_request_policy.api.id
      response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id

      viewer_protocol_policy = "redirect-to-https"
      compress               = true
    }
  }

  # Custom error responses
  custom_error_response {
    error_code            = 400
    error_caching_min_ttl = 10
    response_code         = 400
    response_page_path    = var.error_page_400
  }

  custom_error_response {
    error_code            = 403
    error_caching_min_ttl = 10
    response_code         = 403
    response_page_path    = var.error_page_403
  }

  custom_error_response {
    error_code            = 404
    error_caching_min_ttl = 60
    response_code         = 404
    response_page_path    = var.error_page_404
  }

  custom_error_response {
    error_code            = 500
    error_caching_min_ttl = 5
    response_code         = 500
    response_page_path    = var.error_page_500
  }

  custom_error_response {
    error_code            = 502
    error_caching_min_ttl = 5
    response_code         = 502
    response_page_path    = var.error_page_502
  }

  custom_error_response {
    error_code            = 503
    error_caching_min_ttl = 5
    response_code         = 503
    response_page_path    = var.error_page_503
  }

  custom_error_response {
    error_code            = 504
    error_caching_min_ttl = 5
    response_code         = 504
    response_page_path    = var.error_page_504
  }

  # Geographic restrictions
  restrictions {
    geo_restriction {
      restriction_type = var.geo_restriction_type
      locations        = var.geo_restriction_locations
    }
  }

  # SSL/TLS certificate
  viewer_certificate {
    acm_certificate_arn            = var.acm_certificate_arn
    ssl_support_method             = var.acm_certificate_arn != "" ? "sni-only" : null
    minimum_protocol_version       = var.acm_certificate_arn != "" ? "TLSv1.2_2021" : null
    cloudfront_default_certificate = var.acm_certificate_arn == ""
  }

  # Logging configuration
  dynamic "logging_config" {
    for_each = var.enable_logging ? [1] : []

    content {
      include_cookies = var.log_include_cookies
      bucket          = aws_s3_bucket.logs[0].bucket_domain_name
      prefix          = var.log_prefix
    }
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-cdn"
  })

  depends_on = [
    aws_s3_bucket.logs
  ]
}

###############################################################################
# S3 Bucket Policies for CloudFront OAC Access
###############################################################################

# Policy document for content bucket
data "aws_iam_policy_document" "content_bucket" {
  statement {
    sid    = "AllowCloudFrontServicePrincipalReadOnly"
    effect = "Allow"

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    actions = [
      "s3:GetObject"
    ]

    resources = [
      "${var.content_bucket_arn}/*"
    ]

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.main.arn]
    }
  }
}

# Policy document for assets bucket
data "aws_iam_policy_document" "assets_bucket" {
  statement {
    sid    = "AllowCloudFrontServicePrincipalReadOnly"
    effect = "Allow"

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    actions = [
      "s3:GetObject"
    ]

    resources = [
      "${var.assets_bucket_arn}/*"
    ]

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.main.arn]
    }
  }
}

###############################################################################
# CloudFront Function for URL Rewriting (Optional)
###############################################################################

resource "aws_cloudfront_function" "url_rewrite" {
  count = var.enable_url_rewrite_function ? 1 : 0

  name    = "${var.name_prefix}-url-rewrite"
  runtime = "cloudfront-js-2.0"
  comment = "URL rewriting function for SPA routing"
  publish = true

  code = <<-EOF
    function handler(event) {
      var request = event.request;
      var uri = request.uri;

      // Check if the URI has a file extension
      if (!uri.includes('.')) {
        // If no extension, assume it's a route and serve index.html
        request.uri = '/index.html';
      }

      return request;
    }
  EOF
}

###############################################################################
# CloudWatch Alarms for Monitoring
###############################################################################

resource "aws_cloudwatch_metric_alarm" "high_4xx_errors" {
  count = var.enable_monitoring ? 1 : 0

  alarm_name          = "${var.name_prefix}-cloudfront-high-4xx-errors"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  metric_name         = "4xxErrorRate"
  namespace           = "AWS/CloudFront"
  period              = 300
  statistic           = "Average"
  threshold           = var.alarm_4xx_threshold
  alarm_description   = "CloudFront 4xx error rate is above threshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    DistributionId = aws_cloudfront_distribution.main.id
    Region         = "Global"
  }

  alarm_actions = var.alarm_actions
  ok_actions    = var.alarm_actions

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "high_5xx_errors" {
  count = var.enable_monitoring ? 1 : 0

  alarm_name          = "${var.name_prefix}-cloudfront-high-5xx-errors"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "5xxErrorRate"
  namespace           = "AWS/CloudFront"
  period              = 300
  statistic           = "Average"
  threshold           = var.alarm_5xx_threshold
  alarm_description   = "CloudFront 5xx error rate is above threshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    DistributionId = aws_cloudfront_distribution.main.id
    Region         = "Global"
  }

  alarm_actions = var.alarm_actions
  ok_actions    = var.alarm_actions

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "origin_latency" {
  count = var.enable_monitoring ? 1 : 0

  alarm_name          = "${var.name_prefix}-cloudfront-origin-latency"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  metric_name         = "OriginLatency"
  namespace           = "AWS/CloudFront"
  period              = 300
  statistic           = "Average"
  threshold           = var.alarm_latency_threshold
  alarm_description   = "CloudFront origin latency is above threshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    DistributionId = aws_cloudfront_distribution.main.id
    Region         = "Global"
  }

  alarm_actions = var.alarm_actions
  ok_actions    = var.alarm_actions

  tags = var.tags
}
