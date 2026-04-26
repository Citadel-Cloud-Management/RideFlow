# ===========================================
# RideFlow Kafka Topic Definitions
# ===========================================
# Topics are created via null_resource using the kafka-topics CLI.
# The bootstrap server is obtained from the MSK cluster output.
# Each topic is configured with replication-factor=3 for durability.
# ===========================================

locals {
  bootstrap_brokers = aws_msk_cluster.this.bootstrap_brokers_tls

  # Ride domain topics
  ride_topics = {
    "ride.trip.requested" = {
      partitions = 6
      retention  = 604800000 # 7 days in ms
    }
    "ride.trip.accepted" = {
      partitions = 6
      retention  = 604800000
    }
    "ride.trip.completed" = {
      partitions = 6
      retention  = 604800000
    }
    "ride.trip.cancelled" = {
      partitions = 6
      retention  = 604800000
    }
  }

  # Payment domain topics
  payment_topics = {
    "payment.charge.succeeded" = {
      partitions = 6
      retention  = 604800000
    }
    "payment.charge.failed" = {
      partitions = 6
      retention  = 604800000
    }
  }

  # Driver domain topics
  driver_topics = {
    "driver.status.online" = {
      partitions = 6
      retention  = 604800000
    }
    "driver.status.offline" = {
      partitions = 6
      retention  = 604800000
    }
    "driver.location.updated" = {
      partitions = 12
      retention  = 86400000 # 1 day in ms (high-frequency, short retention)
    }
  }

  # Billing domain topics
  billing_topics = {
    "billing.trial_starting" = {
      partitions = 3
      retention  = 604800000
    }
    "billing.trial_ending" = {
      partitions = 3
      retention  = 604800000
    }
    "billing.payment_succeeded" = {
      partitions = 6
      retention  = 604800000
    }
    "billing.payment_failed" = {
      partitions = 6
      retention  = 604800000
    }
    "billing.subscription_upgraded" = {
      partitions = 3
      retention  = 604800000
    }
    "billing.subscription_cancelled" = {
      partitions = 3
      retention  = 604800000
    }
  }

  # Notification domain topics
  notification_topics = {
    "notification.email" = {
      partitions = 6
      retention  = 259200000 # 3 days in ms
    }
    "notification.push" = {
      partitions = 6
      retention  = 259200000
    }
    "notification.sms" = {
      partitions = 3
      retention  = 259200000
    }
  }

  # Analytics domain topics
  analytics_topics = {
    "analytics.events" = {
      partitions = 12
      retention  = 2592000000 # 30 days in ms
    }
  }

  # Merged map of all topics
  all_topics = merge(
    local.ride_topics,
    local.payment_topics,
    local.driver_topics,
    local.billing_topics,
    local.notification_topics,
    local.analytics_topics,
  )
}

# ----------------------------------------------
# Create Kafka Topics via CLI
# ----------------------------------------------
# Note: This uses a provisioner-based approach. For production environments,
# consider using a dedicated Kafka topic management tool or the
# confluent_kafka_topic Terraform provider for idempotent topic management.
# ----------------------------------------------

resource "null_resource" "kafka_topics" {
  for_each = var.create_topics ? local.all_topics : {}

  triggers = {
    topic_name  = each.key
    partitions  = each.value.partitions
    retention   = each.value.retention
    cluster_arn = aws_msk_cluster.this.arn
  }

  provisioner "local-exec" {
    command = <<-EOT
      kafka-topics.sh \
        --bootstrap-server ${local.bootstrap_brokers} \
        --command-config /tmp/kafka-client.properties \
        --create \
        --if-not-exists \
        --topic ${each.key} \
        --partitions ${each.value.partitions} \
        --replication-factor 3 \
        --config retention.ms=${each.value.retention} \
        --config cleanup.policy=delete \
        --config min.insync.replicas=2
    EOT
  }

  depends_on = [
    aws_msk_cluster.this,
    aws_msk_scram_secret_association.this,
  ]
}

# ----------------------------------------------
# Dead Letter Queue Topics
# ----------------------------------------------

locals {
  dlq_topics = var.create_dlq_topics ? {
    for topic_name, config in local.all_topics :
    "${topic_name}.dlq" => {
      partitions = config.partitions
      retention  = 1209600000 # 14 days in ms
    }
  } : {}
}

resource "null_resource" "kafka_dlq_topics" {
  for_each = var.create_topics ? local.dlq_topics : {}

  triggers = {
    topic_name  = each.key
    partitions  = each.value.partitions
    retention   = each.value.retention
    cluster_arn = aws_msk_cluster.this.arn
  }

  provisioner "local-exec" {
    command = <<-EOT
      kafka-topics.sh \
        --bootstrap-server ${local.bootstrap_brokers} \
        --command-config /tmp/kafka-client.properties \
        --create \
        --if-not-exists \
        --topic ${each.key} \
        --partitions ${each.value.partitions} \
        --replication-factor 3 \
        --config retention.ms=${each.value.retention} \
        --config cleanup.policy=delete
    EOT
  }

  depends_on = [
    aws_msk_cluster.this,
    aws_msk_scram_secret_association.this,
  ]
}
