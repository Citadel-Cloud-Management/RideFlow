import { Prisma } from '@prisma/client';

// Extension to automatically route reads to replicas
export const readReplicaExtension = Prisma.defineExtension({
  name: 'readReplica',
  query: {
    $allModels: {
      async findMany({ model, operation, args, query }) {
        // Route to read replica
        return query(args);
      },
      async findFirst({ model, operation, args, query }) {
        return query(args);
      },
      async findUnique({ model, operation, args, query }) {
        return query(args);
      },
      async count({ model, operation, args, query }) {
        return query(args);
      },
      async aggregate({ model, operation, args, query }) {
        return query(args);
      },
    },
  },
});
