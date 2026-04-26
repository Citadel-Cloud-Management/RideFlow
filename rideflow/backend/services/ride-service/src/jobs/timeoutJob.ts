import Bull, { Job, Queue } from 'bull';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { rideCache } from '../services/rideCache';
import { RideStatus } from '../types/index';
import { rideRepository } from '../database/repositories/rideRepository';

// ===========================================
// JOB DATA INTERFACE
// ===========================================
export interface DriverTimeoutJobData {
  rideId: string;
  driverId: string;
}

// ===========================================
// TIMEOUT QUEUE
// ===========================================
const QUEUE_NAME = 'driver-timeout';

let driverTimeoutQueue: Queue<DriverTimeoutJobData> | null = null;

// Handler function type - will be set by rideService to avoid circular dependency
type TimeoutHandler = (rideId: string) => Promise<void>;
let handleDriverTimeoutFn: TimeoutHandler | null = null;

// ===========================================
// QUEUE INITIALIZATION
// ===========================================
export const initializeTimeoutQueue = (): Queue<DriverTimeoutJobData> => {
  if (driverTimeoutQueue) {
    return driverTimeoutQueue;
  }

  driverTimeoutQueue = new Bull<DriverTimeoutJobData>(QUEUE_NAME, config.database.redisUrl, {
    defaultJobOptions: {
      removeOnComplete: true,
      removeOnFail: 100, // Keep last 100 failed jobs for debugging
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 1000,
      },
    },
  });

  // Set up event listeners
  driverTimeoutQueue.on('error', (error) => {
    logger.error({ error }, 'Driver timeout queue error');
  });

  driverTimeoutQueue.on('failed', (job, error) => {
    logger.error(
      { jobId: job.id, rideId: job.data.rideId, driverId: job.data.driverId, error },
      'Driver timeout job failed'
    );
  });

  driverTimeoutQueue.on('completed', (job) => {
    logger.debug(
      { jobId: job.id, rideId: job.data.rideId, driverId: job.data.driverId },
      'Driver timeout job completed'
    );
  });

  logger.info('Driver timeout queue initialized');
  return driverTimeoutQueue;
};

// ===========================================
// REGISTER TIMEOUT HANDLER
// ===========================================
export const registerTimeoutHandler = (handler: TimeoutHandler): void => {
  handleDriverTimeoutFn = handler;
};

// ===========================================
// START PROCESSING JOBS
// ===========================================
export const startTimeoutProcessor = (): void => {
  const queue = getTimeoutQueue();

  queue.process(async (job: Job<DriverTimeoutJobData>) => {
    const { rideId, driverId } = job.data;
    const log = logger.child({ rideId, driverId, jobId: job.id });

    log.info('Processing driver timeout job');

    try {
      // Check if the ride is still in SEARCHING state
      const cachedRide = await rideCache.getRide(rideId);
      if (!cachedRide) {
        // Try database if not in cache
        const dbRide = await rideRepository.findById(rideId);
        if (!dbRide || dbRide.status !== RideStatus.SEARCHING) {
          log.info(
            { status: dbRide?.status },
            'Ride is no longer in searching state, skipping timeout'
          );
          return;
        }
      } else if (cachedRide.status !== RideStatus.SEARCHING) {
        log.info(
          { status: cachedRide.status },
          'Ride is no longer in searching state, skipping timeout'
        );
        return;
      }

      // Check if the same driver is still pending
      const pendingDriver = await rideCache.getPendingDriver(rideId);
      if (pendingDriver !== driverId) {
        log.info(
          { pendingDriver },
          'Different driver is now pending or no pending driver, skipping timeout'
        );
        return;
      }

      log.info('Driver did not respond, triggering timeout handler');

      // Call the timeout handler
      if (handleDriverTimeoutFn) {
        await handleDriverTimeoutFn(rideId);
      } else {
        log.error('Timeout handler not registered');
        throw new Error('Timeout handler not registered');
      }
    } catch (error) {
      log.error({ error }, 'Error processing driver timeout job');
      throw error; // Re-throw to trigger retry
    }
  });

  logger.info('Driver timeout processor started');
};

// ===========================================
// GET QUEUE INSTANCE
// ===========================================
export const getTimeoutQueue = (): Queue<DriverTimeoutJobData> => {
  if (!driverTimeoutQueue) {
    return initializeTimeoutQueue();
  }
  return driverTimeoutQueue;
};

// ===========================================
// SCHEDULE TIMEOUT JOB
// ===========================================
export const scheduleDriverTimeout = async (
  rideId: string,
  driverId: string,
  delayMs: number = config.timeouts.driverAccept
): Promise<Job<DriverTimeoutJobData>> => {
  const queue = getTimeoutQueue();
  const jobId = `timeout:${rideId}:${driverId}`;

  const job = await queue.add(
    { rideId, driverId },
    {
      delay: delayMs,
      jobId, // Use deterministic job ID for easy cancellation
    }
  );

  logger.debug(
    { rideId, driverId, jobId: job.id, delayMs },
    'Scheduled driver timeout job'
  );

  return job;
};

// ===========================================
// CANCEL TIMEOUT JOB
// ===========================================
export const cancelDriverTimeout = async (rideId: string, driverId: string): Promise<boolean> => {
  const queue = getTimeoutQueue();
  const jobId = `timeout:${rideId}:${driverId}`;

  try {
    const job = await queue.getJob(jobId);
    if (job) {
      const state = await job.getState();
      if (state === 'delayed' || state === 'waiting') {
        await job.remove();
        logger.debug({ rideId, driverId, jobId }, 'Cancelled driver timeout job');
        return true;
      }
      logger.debug(
        { rideId, driverId, jobId, state },
        'Job not in cancellable state'
      );
    } else {
      logger.debug({ rideId, driverId, jobId }, 'Timeout job not found');
    }
    return false;
  } catch (error) {
    logger.error({ error, rideId, driverId, jobId }, 'Error cancelling timeout job');
    return false;
  }
};

// ===========================================
// SHUTDOWN QUEUE
// ===========================================
export const shutdownTimeoutQueue = async (): Promise<void> => {
  if (driverTimeoutQueue) {
    await driverTimeoutQueue.close();
    driverTimeoutQueue = null;
    logger.info('Driver timeout queue closed');
  }
};
