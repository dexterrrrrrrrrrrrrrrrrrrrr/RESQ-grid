import 'dotenv/config';
import { createDatabase } from '../apps/api/src/database.js';
const db = createDatabase();
try {
  const crew = await db.user.findUnique({
    where: { email: 'ambulance@demo.resq.test' },
  });
  const staff = await db.user.findUnique({
    where: { email: 'hospital@demo.resq.test' },
  });
  if (!crew || crew.role !== 'AMBULANCE' || !staff || staff.role !== 'HOSPITAL')
    throw new Error('Run npm run demo:accounts first.');
  const hospitals = [
    {
      id: 'resq-demo-central',
      name: 'Demo Central Care Hospital',
      address: 'Central Bengaluru · sample facility',
      latitude: 12.9716,
      longitude: 77.5946,
      total: 8,
    },
    {
      id: 'resq-demo-east',
      name: 'Demo Eastside Hospital',
      address: 'Indiranagar · sample facility',
      latitude: 12.9784,
      longitude: 77.6408,
      total: 5,
    },
    {
      id: 'resq-demo-south',
      name: 'Demo South Care Hospital',
      address: 'Koramangala · sample facility',
      latitude: 12.9352,
      longitude: 77.6245,
      total: 3,
    },
  ];
  for (const { total, ...hospital } of hospitals) {
    await db.hospital.upsert({
      where: { id: hospital.id },
      update: {},
      create: { ...hospital, staffUserId: staff.id, synthetic: true },
    });
    await db.hospitalResource.upsert({
      where: {
        hospitalId_type: { hospitalId: hospital.id, type: 'GENERAL_BED' },
      },
      update: {},
      create: { hospitalId: hospital.id, total, available: total },
    });
  }
  await db.ambulance.upsert({
    where: { label: 'DEMO A-01' },
    update: {},
    create: {
      label: 'DEMO A-01',
      crewId: crew.id,
      latitude: 12.975,
      longitude: 77.6,
      synthetic: true,
    },
  });
  await db.ambulance.upsert({
    where: { label: 'DEMO A-02' },
    update: {},
    create: {
      label: 'DEMO A-02',
      status: 'OFFLINE',
      latitude: 12.935,
      longitude: 77.624,
      synthetic: true,
    },
  });
  console.log(
    'Sample response network ready: 3 hospitals, 16 starting beds and 2 ambulances (one crewed, one offline). Existing capacity and journeys preserved.',
  );
} finally {
  await db.$disconnect();
}
