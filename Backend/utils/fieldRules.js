const assertPhone = (phone) => {
    if (!/^[0-9]{10}$/.test(String(phone || "").trim())) {
        const error = new Error("Phone number must be exactly 10 digits");
        error.status = 400;
        throw error;
    }
};

const assertPincode = (pincode) => {
    if (!/^[0-9]{6}$/.test(String(pincode || "").trim())) {
        const error = new Error("Pincode must be exactly 6 digits");
        error.status = 400;
        throw error;
    }
};

const normalizeAddress = (address) => {
    if (!address?.city || !address?.state || !address?.pincode || !address?.locality || !address?.street) {
        const error = new Error("Address requires city, state, pincode, locality, and street");
        error.status = 400;
        throw error;
    }
    assertPincode(address.pincode);
    return {
        city: String(address.city).trim(),
        state: String(address.state).trim(),
        pincode: String(address.pincode).trim(),
        locality: String(address.locality).trim(),
        street: String(address.street).trim(),
        ...(address.landmark ? { landmark: String(address.landmark).trim() } : {}),
    };
};

module.exports = {
    assertPhone,
    assertPincode,
    normalizeAddress,
};
