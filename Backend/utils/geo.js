const EARTH_RADIUS_M = 6371000;

const toRad = (deg) => (Number(deg) * Math.PI) / 180;

/** Haversine distance in meters between two lat/lng points */
const distanceMeters = (lat1, lng1, lat2, lng2) => {
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) ** 2
        + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
};

const parseCoordinate = (value, label) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        const error = new Error(`${label} is required`);
        error.status = 400;
        throw error;
    }
    const num = Number(value);
    if (Number.isNaN(num)) {
        const error = new Error(`${label} must be a valid number`);
        error.status = 400;
        throw error;
    }
    return num;
};

const assertLatLng = (latitude, longitude) => {
    const lat = parseCoordinate(latitude, "latitude");
    const lng = parseCoordinate(longitude, "longitude");
    if (lat < -90 || lat > 90) {
        const error = new Error("latitude must be between -90 and 90");
        error.status = 400;
        throw error;
    }
    if (lng < -180 || lng > 180) {
        const error = new Error("longitude must be between -180 and 180");
        error.status = 400;
        throw error;
    }
    return { latitude: lat, longitude: lng };
};

module.exports = {
    distanceMeters,
    parseCoordinate,
    assertLatLng,
};
