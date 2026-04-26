# ===========================================
# RideFlow Kafka Topic Initialization Image
# ===========================================
# This Docker image initializes Kafka topics on startup.
# It waits for Kafka to be ready and creates topics idempotently.

FROM confluentinc/cp-kafka:7.5.0

# Install additional tools
USER root
RUN yum install -y nc && \
    yum clean all

# Copy initialization script
COPY infrastructure/kafka/init-topics.sh /usr/local/bin/init-topics.sh

# Make script executable
RUN chmod +x /usr/local/bin/init-topics.sh

# Set working directory
WORKDIR /usr/local/bin

# Default environment variables
ENV KAFKA_BROKER=kafka:9092

# Health check
HEALTHCHECK --interval=10s --timeout=5s --retries=3 \
    CMD kafka-topics --bootstrap-server ${KAFKA_BROKER} --list > /dev/null 2>&1 || exit 1

# Run the initialization script
ENTRYPOINT ["/usr/local/bin/init-topics.sh"]
