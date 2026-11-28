import axios from 'axios';

const rawApiUrl = process.env.REACT_APP_API_URL || 'http://127.0.0.1:8000/api/';
export const API_BASE_URL = rawApiUrl.endsWith('/') ? rawApiUrl : `${rawApiUrl}/`;

const API = axios.create({
    baseURL: API_BASE_URL,
});

export const setAuthHeaders = ({ role, branch, username } = {}) => {
    const targets = [API.defaults.headers.common, axios.defaults.headers.common];
    targets.forEach((headers) => {
        if (!headers) return;
        if (role) {
            headers['X-User-Role'] = role;
        } else {
            delete headers['X-User-Role'];
        }
        if (branch) {
            headers['X-User-Branch'] = branch;
        } else {
            delete headers['X-User-Branch'];
        }
        if (username) {
            headers['X-User-Name'] = username;
        } else {
            delete headers['X-User-Name'];
        }
    });
};

export const loginUser = (data) => API.post('login/', data);

export const getTransactions = (params) => API.get('transactions/', { params });
export const createTransaction = (data) => API.post('transactions/', data);
export const deleteTransaction = (id) => API.delete(`transactions/${id}/`);

export const getDirectory = (params) => API.get('directory/', { params });
export const createDirectory = (data) => API.post('directory/', data);
export const updateDirectory = (id, data) => API.patch(`directory/${id}/`, data);
export const deleteDirectory = (id) => API.delete(`directory/${id}/`);

export const getPlatformCharges = () => API.get('platform-charges/');
export const createPlatformCharge = (data) => API.post('platform-charges/', data);
export const updatePlatformCharge = (id, data) => API.patch(`platform-charges/${id}/`, data);
export const deletePlatformCharge = (id) => API.delete(`platform-charges/${id}/`);

export const getBillingTransactions = (params) => API.get('billing/', { params });
export const createBillingTransaction = (data) => API.post('billing/', data);
export const updateBillingTransaction = (id, data) => API.patch(`billing/${id}/`, data);
export const deleteBillingTransaction = (id) => API.delete(`billing/${id}/`);

export const getBillingApprovals = (params) => API.get('billing-approvals/', { params });

export default API;
