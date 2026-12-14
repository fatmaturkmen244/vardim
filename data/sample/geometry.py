"""Demo-only conservative street-geometry blacklist filter, with safe Dijkstra.

Check the *full edge polyline*, not just vertices. Equirectangular metres are
suitable for this small local demo, not production GIS or guaranteed safety.
"""
from math import cos, radians
from heapq import heappop, heappush

EARTH_M = 6_371_000.0

def _xy(lat, lon, origin_lat, origin_lon):
    return (
        EARTH_M * radians(lon - origin_lon) * cos(radians(origin_lat)),
        EARTH_M * radians(lat - origin_lat),
    )

def segment_intersects_circle(a, b, circle):
    """True for an edge inside, crossing or tangent to an avoidance circle."""
    lat, lon, radius = circle["lat"], circle["lon"], circle["radius_m"]
    if not 0 < radius <= 1000:
        raise ValueError("radius_m must be (0, 1000]")
    ax, ay = _xy(a["lat"], a["lon"], lat, lon)
    bx, by = _xy(b["lat"], b["lon"], lat, lon)
    vx, vy = bx - ax, by - ay
    vv = vx*vx + vy*vy
    t = max(0.0, min(1.0, -(ax*vx + ay*vy)/vv)) if vv else 0.0
    dx, dy = ax + t*vx, ay + t*vy
    return dx*dx + dy*dy <= radius*radius + 1e-9

def edge_is_allowed(polyline, forbidden):
    """Fail closed on a missing edge; reject any segment crossing a circle."""
    if not polyline:
        return False
    if len(polyline) == 1:
        return not any(segment_intersects_circle(polyline[0], polyline[0], c)
                       for c in forbidden)
    return not any(segment_intersects_circle(a, b, c)
                   for a, b in zip(polyline, polyline[1:]) for c in forbidden)

def filter_edges(edges, forbidden):
    return [edge for edge in edges if edge_is_allowed(edge["polyline"], forbidden)]

def shortest_path(nodes, edges, start, goal, forbidden):
    """Undirected shortest-distance path after hard geometric exclusions.

    Returns (node_ids, distance_m) or None. Not a quantum solver.
    """
    if start not in nodes or goal not in nodes:
        raise ValueError("unknown start / goal")
    adjacency = {key: [] for key in nodes}
    for edge in filter_edges(edges, forbidden):
        a, b = edge["from"], edge["to"]
        if a not in nodes or b not in nodes:
            raise ValueError("edge refers to missing node")
        distance = edge["distance_m"]
        if not isinstance(distance, (int, float)) or not 0 < distance < float("inf"):
            raise ValueError("invalid distance_m")
        adjacency[a].append((b, distance))
        adjacency[b].append((a, distance))
    queue = [(0.0, start, (start,))]
    best = {}
    while queue:
        cost, node, route = heappop(queue)
        if node in best:
            continue
        best[node] = cost
        if node == goal:
            return list(route), cost
        for nxt, meters in adjacency[node]:
            if nxt not in best:
                heappush(queue, (cost + meters, nxt, route + (nxt,)))
    return None
