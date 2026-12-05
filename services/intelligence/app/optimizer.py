import math
from pydantic import BaseModel, Field
from ortools.sat.python import cp_model
import networkx as nx


class Point(BaseModel):
    id: str = Field(max_length=100)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class Demand(Point):
    priority: int = Field(default=1, ge=1, le=3)
    requirement: str = Field(default="GENERAL", max_length=40)


class Facility(Point):
    capacity: int = Field(ge=0, le=10000)
    specialties: list[str] = Field(default_factory=lambda: ["GENERAL"], max_length=20)


class Problem(BaseModel):
    incidents: list[Demand] = Field(max_length=20)
    ambulances: list[Point] = Field(max_length=20)
    hospitals: list[Facility] = Field(max_length=20)
    radius: float = Field(default=50, ge=1, le=100)


def distance(a: Point, b: Point) -> float:
    rad = math.pi / 180
    h = math.sin((b.latitude - a.latitude) * rad / 2) ** 2 + math.cos(a.latitude * rad) * math.cos(b.latitude * rad) * math.sin((b.longitude - a.longitude) * rad / 2) ** 2
    return 12742 * math.asin(math.sqrt(min(1, h)))


def solve(problem: Problem) -> dict:
    model = cp_model.CpModel()
    choices = []
    graph = nx.Graph()
    for i, incident in enumerate(problem.incidents):
        for a, ambulance in enumerate(problem.ambulances):
            pickup = distance(ambulance, incident)
            if pickup > problem.radius:
                continue
            graph.add_edge(f"i:{incident.id}", f"a:{ambulance.id}", weight=pickup)
            for h, hospital in enumerate(problem.hospitals):
                transport = distance(incident, hospital)
                if transport > problem.radius or hospital.capacity < 1 or (incident.requirement != "GENERAL" and incident.requirement not in hospital.specialties):
                    continue
                variable = model.new_bool_var(f"x_{i}_{a}_{h}")
                choices.append((i, a, h, variable, round((pickup + transport) * 1000), pickup, transport))
                graph.add_edge(f"i:{incident.id}", f"h:{hospital.id}", weight=transport)
    for i in range(len(problem.incidents)):
        model.add(sum(c[3] for c in choices if c[0] == i) <= 1)
    for a in range(len(problem.ambulances)):
        model.add(sum(c[3] for c in choices if c[1] == a) <= 1)
    for h, hospital in enumerate(problem.hospitals):
        model.add(sum(c[3] for c in choices if c[2] == h) <= hospital.capacity)
    model.maximize(sum((100000000 * problem.incidents[c[0]].priority - c[4]) * c[3] for c in choices))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 2
    solver.parameters.num_search_workers = 1
    solver.parameters.random_seed = 0
    status = solver.solve(model)
    selected = [c for c in choices if status in (cp_model.OPTIMAL, cp_model.FEASIBLE) and solver.value(c[3])]
    assignments = [{"incidentId": problem.incidents[c[0]].id, "ambulanceId": problem.ambulances[c[1]].id, "resourceId": problem.hospitals[c[2]].id, "pickupKm": round(c[5], 3), "transportKm": round(c[6], 3), "priority": problem.incidents[c[0]].priority, "reason": "Priority-weighted joint allocation; one crew per request, compatible hospital specialty and available bed. Distances are straight-line, not traffic estimates."} for c in selected]
    used = set()
    capacity = {h.id: h.capacity for h in problem.hospitals}
    baseline = []
    for incident in sorted(problem.incidents, key=lambda i: (-i.priority, i.id)):
        eligible_a = [a for a in problem.ambulances if a.id not in used and distance(a, incident) <= problem.radius]
        eligible_h = [h for h in problem.hospitals if capacity[h.id] > 0 and distance(h, incident) <= problem.radius and (incident.requirement == "GENERAL" or incident.requirement in h.specialties)]
        if eligible_a and eligible_h:
            a = min(eligible_a, key=lambda a: (distance(a, incident), a.id))
            h = min(eligible_h, key=lambda h: (distance(h, incident), h.id))
            used.add(a.id)
            capacity[h.id] -= 1
            baseline.append(distance(a, incident) + distance(h, incident))
    return {"status": solver.status_name(status), "optimal": status == cp_model.OPTIMAL, "assignments": assignments, "unassigned": [i.id for i in problem.incidents if i.id not in {a["incidentId"] for a in assignments}], "distanceKm": round(sum(c[5] + c[6] for c in selected), 3), "baseline": {"assigned": len(baseline), "distanceKm": round(sum(baseline), 3)}, "components": nx.number_connected_components(graph) if graph else 0, "basis": "straight-line distance; operator-set urgency; current registered resources"}
