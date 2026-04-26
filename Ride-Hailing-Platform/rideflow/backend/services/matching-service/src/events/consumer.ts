import { Kafka, Consumer, EachMessagePayload } from 'kafkajs';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { matchingService } from '../services/matchingService';
import { KafkaEvent, DriverStatus, VehicleType } from '../types/index';

const kafka = new Kafka({
  clientId: config.kafka.clientId,
  brokers: config.kafka.brokers,
});

let consumer: Consumer;

const SUBSCRIBED_TOPICS = [
  'driver.location',
  'driver.status',
  'ride.match_request',
];

export async function initializeConsumer(): Promise<void> {
  consumer = kafka.consumer({
    groupId: config.kafka.groupId,
  });

  await consumer.connect();

  for (const topic of SUBSCRIBED_TOPICS) {
    await consumer.subscribe({ topic, fromBeginning: false });
  }

  await consumer.run({
    eachMessage: handleMessage,
  });

  logger.info({ topics: SUBSCRIBED_TOPICS }, 'Kafka consumer started');
}

export async function disconnectConsumer(): Promise<void> {
  if (consumer) {
    await consumer.disconnect();
    logger.info('Kafka consumer disconnected');
  }
}

async function handleMessage(payload: EachMessagePayload): Promise<void> {
  const { topic, message } = payload;

  try {
    if (!message.value) return;

    const event: KafkaEvent = JSON.parse(message.value.toString());
    event.timestamp = new Date(event.timestamp);

    switch (topic) {
      case 'driver.location':
        await handleDriverLocation(event);
        break;
      case 'driver.status':
        await handleDriverStatus(event);
        break;
      case 'ride.match_request':
        await handleMatchRequest(event);
        break;
    }
  } catch (error) {
    logger.error({ error, topic }, 'Failed to process message');
  }
}

async function handleDriverLocation(event: KafkaEvent): Promise<void> {
  const { driverId, location, status, vehicleType, heading, speed } = event.data;

  await matchingService.updateDriverLocation(
    driverId,
    location,
    status as DriverStatus,
    vehicleType as VehicleType,
    heading,
    speed
  );
}

async function handleDriverStatus(event: KafkaEvent): Promise<void> {
  const { driverId, status } = event.data;

  if (status === 'offline') {
    await matchingService.removeDriver(driverId);
  }
}

async function handleMatchRequest(event: KafkaEvent): Promise<void> {
  const { rideId, riderId, pickup, dropoff, vehicleType, preferences } = event.data;

  const result = await matchingService.findDrivers({
    rideId,
    riderId,
    pickup,
    dropoff,
    vehicleType,
    preferences,
  });

  logger.info({ rideId, driversFound: result.drivers.length }, 'Match request processed');
}
