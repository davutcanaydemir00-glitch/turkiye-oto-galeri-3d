import type { Vehicle } from './types';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const finite = (value: number, fallback: number) => Number.isFinite(value) ? value : fallback;

/** A stable voice/chassis variation: never changes with fuel or live damage telemetry. */
function identityVariation(vehicle: Vehicle) {
  let hash = 2166136261;
  for (const character of `${vehicle.id}:${vehicle.name}:${vehicle.visualProfile ?? vehicle.category}`) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

export function getVehicleHandling(vehicle: Vehicle, wetness = 0) {
  const category = vehicle.category;
  const performance = category === 'Performans' || category === 'Spor otomobil';
  const utility = category === 'Pickup' || category === 'Hafif ticari';
  const suv = category === 'SUV';
  const classic = category === 'Klasik';
  const compact = category === 'Hatchback' || category === 'Şehir otomobili';
  const variation = identityVariation(vehicle);
  const tires = clamp(vehicle.tiresUpgrade ?? 0, 0, 3);
  const brakes = clamp(vehicle.brakesUpgrade ?? 0, 0, 3);
  const suspension = clamp(vehicle.suspensionUpgrade ?? 0, 0, 3);
  const tireHealth = clamp(vehicle.partHealth?.tires ?? 100, 0, 100) / 100;
  const brakeHealth = clamp(vehicle.partHealth?.brakes ?? 100, 0, 100) / 100;
  const wet = clamp(finite(wetness, 0), 0, 1);
  const dryGrip = (performance ? 1.14 : utility ? 0.82 : suv ? 0.88 : classic ? 0.8 : 0.98)
    * (0.97 + variation * 0.06)
    * (1 + tires * 0.045 + suspension * 0.018)
    * (0.78 + tireHealth * 0.22);
  const grip = dryGrip * (1 - wet * (performance ? 0.37 : 0.3));
  const classBraking = performance ? 10.6 : utility ? 7.4 : suv ? 8.1 : classic ? 7.5 : 8.9;
  const brakingMps2 = Math.min(
    classBraking * (0.96 + variation * 0.08) * (1 + brakes * 0.075) * (0.62 + brakeHealth * 0.38),
    10.8 * grip,
  );
  return {
    // Acceleration and top speed already include engine upgrades in App's effective vehicle.
    accelerationMps2: 27.777778 / clamp(finite(vehicle.acceleration, 10), 2, 35),
    brakingMps2,
    steeringGain: (compact ? 1.52 : performance ? 1.4 : utility ? 1.06 : suv ? 1.16 : 1.27)
      * (0.97 + variation * 0.06),
    steeringResponse: (performance || compact ? 6.2 : utility ? 4.5 : 5.4) + suspension * 0.3,
    grip,
    maxSpeedMps: clamp(finite(vehicle.topSpeed, 160), 30, 450) / 3.6,
    reverseMaxMps: utility ? 5 : performance ? 7 : 6,
    reverseAccelerationMps2: utility ? 2.2 : 2.8,
    rollingDrag: utility || suv ? 0.14 : 0.11,
  };
}

export type MotionInput = {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake?: boolean;
  /** Analog steering from the touch wheel, -1 (left) … 1 (right). Overrides left/right when set. */
  steer?: number;
  /**
   * Selected transmission position. Omitted = classic arcade behaviour (brake
   * reverses after stopping). D never reverses, R drives backwards on throttle,
   * N coasts.
   */
  gear?: DriveGear;
};

export type DriveGear = 'D' | 'N' | 'R';

export type MotionState = { velocity: number; steering: number };

/** Lightweight longitudinal/bicycle-style handling; units are metres, seconds and radians. */
export function stepVehicleMotion(
  state: MotionState,
  input: MotionInput,
  vehicle: Vehicle,
  deltaSeconds: number,
  wetness = 0,
) {
  const dt = clamp(finite(deltaSeconds, 0), 0, 0.1);
  const handling = getVehicleHandling(vehicle, wetness);
  let velocity = clamp(finite(state.velocity, 0), -handling.reverseMaxMps, handling.maxSpeedMps);
  const previous = velocity;
  if (input.gear === 'D' && input.brake && !input.throttle && velocity <= 0) {
    // Automatic gearbox: holding the brake after a stop backs the car up, like before.
    velocity -= handling.reverseAccelerationMps2 * dt;
  } else if (input.gear) {
    if (input.brake || (input.gear === 'D' && velocity < 0 && input.throttle) || (input.gear === 'R' && velocity > 0 && input.throttle)) {
      // Brake, or throttle against the current direction, slows towards a stop and holds it.
      velocity = Math.sign(velocity) * Math.max(0, Math.abs(velocity) - handling.brakingMps2 * dt);
    } else if (input.throttle && input.gear === 'D') {
      velocity += handling.accelerationMps2 * Math.min(1, handling.grip / 0.95) * dt;
    } else if (input.throttle && input.gear === 'R') {
      velocity -= handling.reverseAccelerationMps2 * dt;
    } else {
      const drag = (handling.rollingDrag + 0.00026 * velocity * velocity) * dt;
      velocity = Math.sign(velocity) * Math.max(0, Math.abs(velocity) - drag);
    }
  } else if (input.throttle && !input.brake) {
    if (velocity < 0) velocity = Math.min(0, velocity + handling.brakingMps2 * dt);
    else {
      const traction = Math.min(1, handling.grip / 0.95);
      velocity += handling.accelerationMps2 * traction * dt;
    }
  } else if (input.brake) {
    // S first stops a forward-moving car, then engages reverse on a later step.
    velocity = velocity > 0
      ? Math.max(0, velocity - handling.brakingMps2 * dt)
      : velocity - handling.reverseAccelerationMps2 * dt;
  } else {
    const drag = (handling.rollingDrag + 0.00026 * velocity * velocity) * dt;
    velocity = Math.sign(velocity) * Math.max(0, Math.abs(velocity) - drag);
  }
  if (input.handbrake) {
    velocity = Math.sign(velocity) * Math.max(0, Math.abs(velocity) - 5.8 * handling.grip * dt);
  }
  velocity = clamp(velocity, -handling.reverseMaxMps, handling.maxSpeedMps);
  const digitalSteering = Number(input.right) - Number(input.left);
  const targetSteering = digitalSteering !== 0 || input.steer === undefined
    ? digitalSteering
    : clamp(finite(input.steer, 0), -1, 1);
  const oldSteering = clamp(finite(state.steering, 0), -1, 1);
  const steering = oldSteering + (targetSteering - oldSteering)
    * (1 - Math.exp(-handling.steeringResponse * dt));
  const steeringAtSpeed = Math.min(1, Math.abs(velocity) / 5) / (1 + Math.abs(velocity) / 24);
  const handbrakeRotation = input.handbrake && Math.abs(velocity) > 3 ? 1.22 : 1;
  const yawRate = steering * steeringAtSpeed * handling.steeringGain
    * Math.min(1.15, handling.grip) * Math.sign(velocity) * handbrakeRotation;
  return { velocity, steering, yawRate, acceleration: dt > 0 ? (velocity - previous) / dt : 0 };
}

export type EngineTelemetry = {
  rpm: number;
  gear: number;
  firingHz: number;
  cylinders: number;
  timbre: 'compact' | 'diesel' | 'touring' | 'sport' | 'classic';
};

export function getEngineTelemetry(vehicle: Vehicle, speedKmh: number, throttle: boolean): EngineTelemetry {
  const category = vehicle.category;
  const hypercar = vehicle.visualProfile?.startsWith('hypercar') ?? category === 'Performans';
  const sport = hypercar || category === 'Spor otomobil' || category === 'Performans';
  const diesel = category === 'Pickup' || category === 'Hafif ticari';
  const classic = category === 'Klasik';
  const compact = category === 'Hatchback' || category === 'Şehir otomobili';
  const restomod = vehicle.visualProfile === 'classic-restomod';
  const cylinders = hypercar || restomod ? 8 : sport || category === 'Lüks otomobil' || category === 'SUV'
    ? 6 : compact && category === 'Şehir otomobili' ? 3 : 4;
  const timbre = diesel ? 'diesel' : classic ? 'classic' : sport ? 'sport' : compact ? 'compact' : 'touring';
  const speed = finite(speedKmh, 0);
  const absoluteSpeed = Math.abs(speed);
  const idle = diesel ? 710 : classic ? 650 : sport ? 870 : 790;
  const redline = diesel ? 4450 : classic && !restomod ? 5200 : sport ? 7900 : 6500;
  const gearSpan = clamp(finite(vehicle.topSpeed, 180), 60, 450) / 6;
  const gear = absoluteSpeed < 0.7 ? 0 : speed < 0 ? -1 : clamp(Math.floor(absoluteSpeed / gearSpan) + 1, 1, 6);
  const fraction = gear === -1 ? absoluteSpeed / 27 : absoluteSpeed / gearSpan - Math.max(0, gear - 1);
  const drivingRpm = gear === 0
    ? idle + (throttle ? 1950 : 0)
    : (gear === 1 || gear === -1 ? idle : redline * 0.4)
      + clamp(fraction, 0, 1) * (redline * (gear > 1 ? 0.52 : 0.79) - idle)
      + (throttle ? 180 : 0);
  const rpm = Math.round(clamp(drivingRpm, idle, redline));
  const voicePitch = 0.98 + identityVariation(vehicle) * 0.04;
  return { rpm, gear, cylinders, firingHz: rpm / 120 * cylinders * voicePitch, timbre };
}
