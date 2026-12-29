import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three'

import { BONE_PARENTS, LEG_REACH_MAX, SIDES, STILL_BODY, WRIST_BEND_MAX } from './constants'
import type { ArmPose, BodyOffsets, BoneName, FigureRig, LegPose, Side, Triple } from './types'

/** Места суставов в нейтральной позе модели. */
export type Joints = Readonly<Record<BoneName, Vector3>>

type Rotations = Record<BoneName, Quaternion>

/** Положение тела: место таза и повороты всех костей в осях фигуры, а не относительно предка. */
export type Body = {
  readonly hips: Vector3
  readonly rotations: Readonly<Rotations>
}

/** Направления и ось сгиба руки: `rest` — в нейтральной позе, `posed` — в стойке относительно груди. */
type Arm = {
  readonly clavicle: Quaternion
  readonly rest: { readonly upper: Vector3; readonly fore: Vector3; readonly hinge: Vector3 }
  readonly posed: { readonly upper: Vector3; readonly fore: Vector3; readonly hinge: Vector3 }
  /** Куда смотрит кулак и ось, поперёк которой он сгибается, в нейтральной позе. */
  readonly palm: Vector3
  readonly wrist: Vector3
  /** Доворот кисти, чтобы кулак лёг вдоль рукояти. */
  readonly twist: number
  readonly bend: number
}

type Leg = {
  readonly thigh: Vector3
  readonly shin: Vector3
  readonly thighLength: number
  readonly shinLength: number
  /** Сустав стопы, когда подошва лежит на полу. */
  readonly ankle: Vector3
  readonly yaw: number
  readonly knee: Vector3
  readonly isRear: boolean
}

/** Стойка, приведённая к скелету: считается один раз, а `solveBody` ставит по ней тело в каждом кадре. */
export type Stance = {
  readonly joints: Joints
  readonly hips: Vector3
  readonly torso: Readonly<Record<'hips' | 'spine' | 'chest' | 'neck' | 'head', Quaternion>>
  readonly arms: Readonly<Record<Side, Arm>>
  readonly legs: Readonly<Record<Side, Leg>>
  /** Расстояние от сустава стопы до подушечки: на ней стоит стопа с поднятой пяткой. */
  readonly ball: number
}

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)

/** Готовит стойку. Точка лица встаёт над осью поворота: при повороте маска остаётся на месте. */
export const createStance = (joints: Joints, { pose, slots, sole }: FigureRig): Stance => {
  const hips = fromDegrees(pose.hips.rotation)
  const spine = chain(hips, fromDegrees(pose.spine))
  const chest = chain(spine, fromDegrees(pose.chest))
  const head = fromDegrees(pose.head)
  const neck = chest.clone().slerp(head, 0.55)

  const stance: Stance = {
    joints,
    hips: joints.hips.clone().add(toVector(pose.hips.offset)),
    torso: { hips, spine, chest, neck, head },
    arms: { L: createArm(joints, 'L', pose.arms.L, chest), R: createArm(joints, 'R', pose.arms.R, chest) },
    legs: { L: createLeg(joints, 'L', pose.legs.L), R: createLeg(joints, 'R', pose.legs.R) },
    ball: sole.ball,
  }

  const face = pointOn(stance, solveBody(stance, STILL_BODY), slots.face.bone, toVector(slots.face.position))
  const toAxis = new Vector3(-face.x, 0, -face.z)
  for (const point of [stance.hips, stance.legs.L.ankle, stance.legs.R.ankle]) point.add(toAxis)
  return stance
}

/** Ставит тело: повороты костей по стойке и смещениям. Стопы стоят на полу, колени находит обратная кинематика. */
export const solveBody = (stance: Stance, offsets: BodyOffsets): Body => {
  const { torso } = stance
  const hips = stance.hips.clone().add(new Vector3(offsets.shift, -offsets.drop, 0))
  /** Поворот и наклон корпуса; `share` — какую часть наклона берёт звено. */
  const lean = (yaw: number, share: number) =>
    chain(about(Y, yaw), about(X, offsets.lean * share), about(Z, offsets.roll * share))

  const pelvis = chain(about(Y, offsets.hips), about(Z, -offsets.shift * 1.1), torso.hips)
  const chest = chain(lean(offsets.chest, 1), about(X, -offsets.breath * 0.007), torso.chest)
  const [left, right] = SIDES.map((side) => ({
    arm: solveArm(stance.arms[side], side, chest, offsets),
    leg: solveLeg(stance, side, hips, pelvis, offsets),
  }))

  return {
    hips,
    rotations: {
      hips: pelvis,
      spine: chain(lean(MathUtils.lerp(offsets.hips, offsets.chest, 0.45), 0.5), torso.spine),
      chest,
      neck: chain(about(Y, MathUtils.lerp(offsets.chest, offsets.head, 0.5)), about(X, offsets.nod * 0.35), torso.neck),
      head: chain(about(Y, offsets.head), about(X, offsets.nod), about(Z, offsets.tilt), torso.head),
      clavL: left.arm.clavicle,
      armL: left.arm.upper,
      foreL: left.arm.fore,
      handL: left.arm.hand,
      sleeveL: left.arm.sleeve,
      thighL: left.leg.thigh,
      shinL: left.leg.shin,
      footL: left.leg.foot,
      skirtFL: left.leg.skirtFront,
      skirtBL: left.leg.skirtBack,
      clavR: right.arm.clavicle,
      armR: right.arm.upper,
      foreR: right.arm.fore,
      handR: right.arm.hand,
      sleeveR: right.arm.sleeve,
      thighR: right.leg.thigh,
      shinR: right.leg.shin,
      footR: right.leg.foot,
      skirtFR: right.leg.skirtFront,
      skirtBR: right.leg.skirtBack,
      ...solveBelt(pelvis, left.leg.skirtFront, right.leg.skirtFront, offsets),
    },
  }
}

/** Где оказалась точка, снятая в нейтральной позе и закреплённая на кости. */
export const pointOn = (stance: Stance, body: Body, bone: BoneName, rest: Vector3): Vector3 =>
  rest
    .clone()
    .sub(stance.joints[bone])
    .applyQuaternion(body.rotations[bone])
    .add(jointAt(stance, body, bone))

const jointAt = (stance: Stance, body: Body, bone: BoneName): Vector3 => {
  const parent = BONE_PARENTS[bone]
  return parent === null ? body.hips.clone() : pointOn(stance, body, parent, stance.joints[bone])
}

const createArm = (joints: Joints, side: Side, pose: ArmPose, chest: Quaternion): Arm => {
  const [shoulder, elbow, wristJoint] = [joints[`arm${side}`], joints[`fore${side}`], joints[`hand${side}`]]
  const rest = { upper: directionOf(shoulder, elbow), fore: directionOf(elbow, wristJoint) }
  const posed = { upper: toVector(pose.upper).normalize(), fore: toVector(pose.fore).normalize() }
  const [restHinge, posedHinge] = [hingeOf(rest.upper, rest.fore, Z), hingeOf(posed.upper, posed.fore, Z)]
  const palm = flatten(Z, rest.fore)
  const wrist = rest.fore.clone().cross(palm)

  // Кулак поворачивается вокруг предплечья, пока не посмотрит вдоль рукояти, остаток берёт сгиб кисти
  const grip = toVector(pose.grip).normalize()
  const held = palm.clone().applyQuaternion(aim(rest.fore, restHinge, posed.fore, posedHinge))
  const alongGrip = flatten(grip, posed.fore)
  const twist = Math.atan2(held.clone().cross(alongGrip).dot(posed.fore), held.dot(alongGrip))
  const bend = -MathUtils.clamp(Math.asin(clampUnit(grip.dot(posed.fore))), -WRIST_BEND_MAX, WRIST_BEND_MAX)

  const toChest = chest.clone().invert()
  return {
    clavicle: fromDegrees(pose.clavicle),
    rest: { ...rest, hinge: restHinge },
    posed: {
      upper: posed.upper.applyQuaternion(toChest),
      fore: posed.fore.applyQuaternion(toChest),
      hinge: posedHinge.applyQuaternion(toChest),
    },
    palm,
    wrist,
    twist,
    bend,
  }
}

const createLeg = (joints: Joints, side: Side, pose: LegPose): Leg => {
  const [hip, knee, ankle] = [joints[`thigh${side}`], joints[`shin${side}`], joints[`foot${side}`]]
  const [x, z] = pose.foot
  return {
    thigh: directionOf(hip, knee),
    shin: directionOf(knee, ankle),
    thighLength: hip.distanceTo(knee),
    shinLength: knee.distanceTo(ankle),
    ankle: new Vector3(x, ankle.y, z),
    yaw: MathUtils.degToRad(pose.yaw),
    knee: toVector(pose.knee).normalize(),
    isRear: pose.isRear,
  }
}

/** Рука идёт за грудью: плечо, предплечье и рукав могут отстать от неё. */
const solveArm = (
  { clavicle, rest, posed, palm, wrist, twist, bend }: Arm,
  side: Side,
  chest: Quaternion,
  offsets: BodyOffsets
) => {
  const mirror = side === 'L' ? 1 : -1
  const fist = offsets[`fist${side}`]
  const shrug = offsets[`shrug${side}`] + offsets.breath * 0.012 + offsets.flare * 0.12

  const upperFrame = chain(about(Y, offsets[`arm${side}`]), chest, about(Z, mirror * offsets.flare * 0.5))
  const foreFrame = chain(about(Y, offsets[`fore${side}`]), upperFrame)
  const upper = posed.upper.clone().applyQuaternion(upperFrame)
  const along = posed.fore.clone().applyQuaternion(foreFrame)
  const hinge = hingeOf(upper, along, posed.hinge.clone().applyQuaternion(upperFrame))

  // Половину поворота кисти берёт предплечье, иначе ткань у запястья скручивается
  const halfTwist = about(rest.fore, twist / 2)
  const fore = chain(aim(rest.fore, rest.hinge, along, hinge), halfTwist)
  return {
    clavicle: chain(chest, about(Z, mirror * shrug), clavicle),
    upper: aim(rest.upper, rest.hinge, upper, hinge),
    fore,
    hand: chain(fore, halfTwist, about(palm, mirror * fist), about(wrist, bend + fist / 2)),
    sleeve: chain(about(Y, offsets.sleeve), about(X, offsets.sleeve * 0.6), fore),
  }
}

/** Стопа стоит на месте, а бедро и голень дотягиваются до неё от таза; колено смотрит в свою сторону. */
const solveLeg = (
  { joints, legs, ball }: Stance,
  side: Side,
  hips: Vector3,
  pelvis: Quaternion,
  offsets: BodyOffsets
) => {
  const leg = legs[side]
  const lift = leg.isRear ? offsets.heel : offsets.heelF
  const flatFoot = about(Y, leg.yaw)
  const foot = chain(flatFoot, about(X, lift))
  // Пятка поднимается, а подушечка остаётся на месте
  const toBall = new Vector3(0, -leg.ankle.y, ball)
  const ankle = leg.ankle.clone().add(toBall.clone().applyQuaternion(flatFoot)).sub(toBall.applyQuaternion(foot))

  const hip = joints[`thigh${side}`].clone().sub(joints.hips).applyQuaternion(pelvis).add(hips)
  const reach = ankle.clone().sub(hip)
  const { thighLength, shinLength } = leg
  const length = Math.min(reach.length(), (thighLength + shinLength) * LEG_REACH_MAX)
  const direction = reach.normalize()
  const cosine = clampUnit((thighLength ** 2 + length ** 2 - shinLength ** 2) / (2 * thighLength * length))
  const forward = flatten(leg.knee.clone().applyQuaternion(about(Y, offsets.hips * 0.6)), direction)

  const thighTo = direction
    .clone()
    .multiplyScalar(cosine)
    .addScaledVector(forward, Math.sqrt(1 - cosine ** 2))
  const shinTo = ankle.sub(hip.addScaledVector(thighTo, thighLength)).normalize()
  const hinge = forward.clone().cross(direction).normalize()
  const thigh = aim(leg.thigh, Z.clone().cross(leg.thigh).normalize(), thighTo, hinge)

  // Полы лежат на бёдрах: передняя тянется за поднятым бедром, задняя — за отведённым назад
  const raised = MathUtils.clamp(thighTo.z * 1.6 + 0.5, 0, 1)
  const sway = chain(about(X, offsets.clothZ), about(Z, offsets.clothX))
  const front = pelvis.clone().slerp(thigh, MathUtils.lerp(0.3, 0.97, raised))
  return {
    thigh,
    shin: aim(leg.shin, Z.clone().cross(leg.shin).normalize(), shinTo, hinge),
    foot,
    skirtFront: chain(sway, about(X, -0.13 * MathUtils.smoothstep(raised, 0.5, 1)), front),
    skirtBack: chain(sway, pelvis.clone().slerp(thigh, MathUtils.lerp(0.85, 0.3, raised))),
  }
}

/** Концы пояса висят между передними полами. */
const solveBelt = (pelvis: Quaternion, left: Quaternion, right: Quaternion, offsets: BodyOffsets) => {
  const middle = left.clone().slerp(right, 0.5)
  const sway = chain(about(X, offsets.clothZ * 1.2), about(Z, offsets.clothX * 1.5))
  const tipSway = chain(about(X, offsets.tipZ), about(Z, offsets.tipX))
  const [tailL, tailR] = [left, right].map((skirt) =>
    chain(sway, pelvis.clone().slerp(middle.clone().slerp(skirt, 0.35), 0.86))
  )
  // Нижнее звено тянет вниз собственный вес
  const [tipL, tipR] = [tailL, tailR].map((tail) => chain(tipSway, new Quaternion().slerp(tail, 0.42)))
  return { tailL, tipL, tailR, tipR }
}

const toVector = (triple: Triple): Vector3 => new Vector3(...triple)

const directionOf = (from: Vector3, to: Vector3): Vector3 => to.clone().sub(from).normalize()

const fromDegrees = ([x, y, z]: Triple): Quaternion =>
  new Quaternion().setFromEuler(new Euler(MathUtils.degToRad(x), MathUtils.degToRad(y), MathUtils.degToRad(z), 'YXZ'))

const about = (axis: Vector3, angle: number): Quaternion => new Quaternion().setFromAxisAngle(axis, angle)

/** Повороты один в другом: первый — внешний. */
const chain = (...rotations: Quaternion[]): Quaternion =>
  rotations.reduce((result, rotation) => result.multiply(rotation), new Quaternion())

/** Часть вектора поперёк оси, единичной длины. */
const flatten = (vector: Vector3, axis: Vector3): Vector3 =>
  vector.clone().addScaledVector(axis, -vector.dot(axis)).normalize()

/** Ось сгиба двух звеньев. У почти прямой руки её не видно, и сторону сгиба подсказывает `fallback`. */
const hingeOf = (upper: Vector3, fore: Vector3, fallback: Vector3): Vector3 => {
  const hinge = upper.clone().cross(fore)
  return hinge.length() < 0.05 ? upper.clone().cross(fallback).normalize() : hinge.normalize()
}

/** Поворот, который переводит направление кости и ось её сгиба в новые. */
const aim = (from: Vector3, fromHinge: Vector3, to: Vector3, toHinge: Vector3): Quaternion =>
  frameOf(to, toHinge).multiply(frameOf(from, fromHinge).invert())

const frameOf = (direction: Vector3, hinge: Vector3): Quaternion => {
  const across = flatten(hinge, direction)
  return new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(direction, across, direction.clone().cross(across))
  )
}

const clampUnit = (value: number): number => MathUtils.clamp(value, -1, 1)
