/** MET values for common training and daily activity. */
export interface Activity {
  id: string;
  name: string;
  met: number;
}

export const ACTIVITIES: Activity[] = [
  { id: 'walk-easy', name: 'Walking, easy (4 km/h)', met: 3.0 },
  { id: 'walk-brisk', name: 'Walking, brisk (6.5 km/h)', met: 5.0 },
  { id: 'hike', name: 'Hiking', met: 6.0 },
  { id: 'run-8', name: 'Running (8 km/h)', met: 8.3 },
  { id: 'run-10', name: 'Running (10 km/h)', met: 9.8 },
  { id: 'run-12', name: 'Running (12 km/h)', met: 11.8 },
  { id: 'treadmill-incline', name: 'Treadmill, incline walking', met: 6.5 },
  { id: 'cycle-leisure', name: 'Cycling, leisure', met: 4.0 },
  { id: 'cycle-vigorous', name: 'Cycling, vigorous', met: 8.0 },
  { id: 'spin', name: 'Spin class', met: 8.5 },
  { id: 'swim', name: 'Swimming, laps', met: 7.0 },
  { id: 'row', name: 'Rowing machine', met: 7.0 },
  { id: 'elliptical', name: 'Elliptical', met: 5.0 },
  { id: 'stairs', name: 'Stair climbing', met: 8.8 },
  { id: 'weights', name: 'Weight training', met: 3.5 },
  { id: 'hiit', name: 'HIIT circuit', met: 8.0 },
  { id: 'crossfit', name: 'CrossFit', met: 9.0 },
  { id: 'yoga', name: 'Yoga', met: 2.5 },
  { id: 'pilates', name: 'Pilates', met: 3.0 },
  { id: 'stretch', name: 'Mobility & stretching', met: 2.3 },
  { id: 'basketball', name: 'Basketball', met: 6.5 },
  { id: 'soccer', name: 'Soccer', met: 7.0 },
  { id: 'tennis', name: 'Tennis', met: 7.3 },
  { id: 'boxing', name: 'Boxing, bag work', met: 7.8 },
  { id: 'climbing', name: 'Rock climbing', met: 7.5 },
  { id: 'skiing', name: 'Skiing', met: 7.0 },
  { id: 'dance', name: 'Dancing', met: 5.0 },
  { id: 'golf', name: 'Golf, walking', met: 4.8 },
  { id: 'housework', name: 'Housework', met: 3.3 },
  { id: 'garden', name: 'Gardening', met: 3.8 },
  { id: 'jump-rope', name: 'Jump rope', met: 12.3 },
];

export const ACTIVITY_BY_ID: Map<string, Activity> = new Map(ACTIVITIES.map((a) => [a.id, a]));
