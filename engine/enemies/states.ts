/**
 * The standard behaviours. Each is independent: it reads the agent's senses,
 * sets destination, facing and attacking, and names the state to move to.
 */
import { bearingTo, distanceTo, type Agent } from './Agent';
import type { State } from './StateMachine';

const ARRIVED = 0.7;

const canSee = (agent: Agent): boolean => agent.aware && agent.sighting?.result === 'visible';
const inRange = (agent: Agent): boolean =>
  (agent.sighting?.distance ?? Infinity) <= agent.definition.attack.range;

/** How a calm enemy responds to what it notices. */
function react(agent: Agent): string | undefined {
  if (canSee(agent)) {
    return inRange(agent) || agent.definition.holdsPosition ? 'engage' : 'pursue';
  }
  return agent.alert ? 'investigate' : undefined;
}

const idle: State<Agent> = {
  id: 'idle',
  tick(agent) {
    if (distanceTo(agent, agent.home.position) > ARRIVED) agent.destination = agent.home.position;
    else agent.facing = agent.home.yaw;
    return react(agent);
  },
};

const patrol: State<Agent> = {
  id: 'patrol',
  tick(agent) {
    const { patrol: route } = agent;
    if (distanceTo(agent, route[agent.patrolIndex]) <= ARRIVED) {
      agent.patrolIndex = (agent.patrolIndex + 1) % route.length;
    }
    agent.destination = route[agent.patrolIndex];
    return react(agent);
  },
};

/** Go to where something was noticed, look around, then give up. */
function investigate(): State<Agent> {
  const searching = new WeakMap<Agent, number>();
  return {
    id: 'investigate',
    enter: (agent) => void searching.set(agent, 0),
    tick(agent, dt) {
      if (canSee(agent)) return react(agent);
      if (agent.alert) {
        agent.lastKnown = agent.alert;
        agent.alert = null;
        searching.set(agent, 0);
      }
      const goal = agent.lastKnown;
      if (!goal) return 'return';
      const stationary = agent.definition.holdsPosition;
      if (!stationary && distanceTo(agent, goal) > ARRIVED) {
        agent.destination = goal;
        return;
      }
      const elapsed = (searching.get(agent) ?? 0) + dt;
      searching.set(agent, elapsed);
      // Sweep the view from side to side around the point of interest.
      const toward = stationary ? bearingTo(agent, goal) : agent.yaw;
      agent.facing = toward + Math.sin(elapsed * 2.4) * (stationary ? 0.8 : 1.2);
      return elapsed >= agent.definition.searchTime ? 'return' : undefined;
    },
  };
}

const pursue: State<Agent> = {
  id: 'pursue',
  tick(agent) {
    if (canSee(agent) && inRange(agent)) return 'engage';
    const goal = agent.lastKnown;
    if (!goal) return 'return';
    agent.destination = goal;
    const lost = agent.sighting?.result !== 'visible';
    if (!agent.aware || (lost && distanceTo(agent, goal) <= ARRIVED)) return 'investigate';
  },
};

const engage: State<Agent> = {
  id: 'engage',
  tick(agent) {
    const goal = agent.lastKnown;
    if (!goal) return 'return';
    const stationary = agent.definition.holdsPosition;
    if (!canSee(agent)) return stationary ? 'investigate' : 'pursue';
    const distance = agent.sighting!.distance;
    if (!stationary && distance > agent.definition.attack.range * 1.15) return 'pursue';
    agent.facing = bearingTo(agent, goal);
    agent.attacking = inRange(agent);
    // Short-ranged attackers keep closing in while they swing.
    const reach = agent.definition.attack.range;
    if (!stationary && reach < 3 && distance > reach * 0.75) agent.destination = goal;
  },
};

const returnHome: State<Agent> = {
  id: 'return',
  enter(agent) {
    agent.lastKnown = null;
    agent.aware = false;
    agent.seenFor = 0;
  },
  tick(agent) {
    const goal = agent.patrol[agent.patrolIndex] ?? agent.home.position;
    if (distanceTo(agent, goal) <= ARRIVED) return agent.patrol.length ? 'patrol' : 'idle';
    agent.destination = goal;
    return react(agent);
  },
};

/** A fresh set of the standard states. Replace or extend it for new behaviour. */
export function standardStates(): State<Agent>[] {
  return [idle, patrol, investigate(), pursue, engage, returnHome];
}
