/**
 * Non-medical safety gate for the coach. It never diagnoses anything; it
 * refuses to offer restriction-aware suggestions when the profile or target
 * looks unsafe, and it marks maintenance-only situations so the UI can avoid
 * presenting a deficit as a goal.
 */
import { bmi, type Profile, type Targets } from '../nutrition';

export interface SafetyFinding {
  code:
    | 'under-18'
    | 'medical-caution'
    | 'underweight-loss'
    | 'manual-target-floor'
    | 'underweight-maintain'
    | 'rapid-loss'
    | 'low-target';
  message: string;
}

export interface SafetyResult {
  allowed: boolean;
  maintainOnly: boolean;
  blocks: SafetyFinding[];
  cautions: SafetyFinding[];
}

export function intakeFloor(sex: Profile['sex']): number {
  return sex === 'male' ? 1_500 : 1_200;
}

export function evaluateCoachSafety(input: {
  profile: Profile;
  targets: Targets;
  manual: boolean;
  medicalCaution: boolean;
}): SafetyResult {
  const { profile, targets, manual, medicalCaution } = input;
  const blocks: SafetyFinding[] = [];
  const cautions: SafetyFinding[] = [];
  const floor = intakeFloor(profile.sex);

  if (profile.age < 18) {
    blocks.push({
      code: 'under-18',
      message: 'The coach is off for under-18s. Fuel does not provide diet guidance to minors.',
    });
  }
  if (medicalCaution) {
    blocks.push({
      code: 'medical-caution',
      message:
        'The coach is off because you marked a medical condition, pregnancy or a history of disordered eating.',
    });
  }

  const bmiValue = bmi(profile);
  if (bmiValue > 0 && bmiValue < 18.5) {
    if (profile.goal === 'lose') {
      blocks.push({
        code: 'underweight-loss',
        message: 'A fat-loss goal is blocked while BMI is below 18.5.',
      });
    } else {
      cautions.push({
        code: 'underweight-maintain',
        message: 'BMI is below 18.5. Suggestions stay maintenance-only; no deficit is encouraged.',
      });
    }
  }

  if (manual && targets.kcal < floor) {
    blocks.push({
      code: 'manual-target-floor',
      message: `A manual target below ${floor.toLocaleString()} kcal is blocked for safety.`,
    });
  }

  if (profile.goal === 'lose') {
    if (profile.rateKgPerWeek > 1) {
      cautions.push({
        code: 'rapid-loss',
        message: 'A loss rate above 1 kg a week is too fast for coach suggestions.',
      });
    } else if (targets.kcal < floor + 100) {
      cautions.push({
        code: 'low-target',
        message: 'This target is close to the intake floor, so suggestions stay maintenance-only.',
      });
    }
  }

  return {
    allowed: blocks.length === 0,
    maintainOnly: blocks.length === 0 && cautions.length > 0,
    blocks,
    cautions,
  };
}
