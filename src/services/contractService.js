import axiosInstance from '../utils/axios';
import { createContractService } from './apiFactory';

export default createContractService(axiosInstance);
