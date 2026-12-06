import axiosInstance from '../utils/axios';
import { createTenantService } from './apiFactory';

export default createTenantService(axiosInstance);
