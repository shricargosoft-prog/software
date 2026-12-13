// All Indian States and Union Territories with their main cities / district HQs.
// To add a city, just add it to the list of its state.
// (If a city is not in the list, the form also lets you type it manually.)

export const INDIA_LOCATIONS = {
  // ---------- States ----------
  'Andhra Pradesh': ['Visakhapatnam', 'Vijayawada', 'Guntur', 'Nellore', 'Kurnool', 'Kakinada', 'Rajahmundry', 'Tirupati', 'Kadapa', 'Anantapur', 'Eluru', 'Ongole', 'Chittoor', 'Srikakulam', 'Vizianagaram', 'Machilipatnam', 'Bhimavaram', 'Tenali', 'Proddatur', 'Hindupur', 'Nandyal', 'Adoni', 'Amaravati'],
  'Arunachal Pradesh': ['Itanagar', 'Naharlagun', 'Pasighat', 'Tawang', 'Ziro', 'Bomdila', 'Tezu', 'Along', 'Roing', 'Khonsa', 'Namsai', 'Daporijo'],
  Assam: ['Guwahati', 'Dibrugarh', 'Silchar', 'Jorhat', 'Nagaon', 'Tinsukia', 'Tezpur', 'Bongaigaon', 'Dhubri', 'Diphu', 'Goalpara', 'Sivasagar', 'Karimganj', 'North Lakhimpur', 'Barpeta', 'Golaghat', 'Kokrajhar', 'Hailakandi', 'Nalbari', 'Mangaldoi'],
  Bihar: ['Patna', 'Gaya', 'Bhagalpur', 'Muzaffarpur', 'Purnia', 'Darbhanga', 'Bihar Sharif', 'Arrah', 'Begusarai', 'Katihar', 'Munger', 'Chhapra', 'Saharsa', 'Sasaram', 'Hajipur', 'Dehri', 'Siwan', 'Motihari', 'Nawada', 'Bettiah', 'Kishanganj', 'Sitamarhi', 'Buxar', 'Aurangabad (Bihar)', 'Madhubani', 'Samastipur', 'Jehanabad'],
  Chhattisgarh: ['Raipur', 'Bhilai', 'Durg', 'Bilaspur', 'Korba', 'Rajnandgaon', 'Raigarh', 'Jagdalpur', 'Ambikapur', 'Dhamtari', 'Mahasamund', 'Kanker', 'Janjgir', 'Kawardha', 'Bemetara', 'Balod', 'Mungeli'],
  Goa: ['Panaji', 'Margao', 'Vasco da Gama', 'Mapusa', 'Ponda', 'Bicholim', 'Curchorem', 'Canacona', 'Quepem', 'Sanquelim', 'Valpoi', 'Pernem'],
  Gujarat: ['Ahmedabad', 'Surat', 'Vadodara', 'Rajkot', 'Bhavnagar', 'Jamnagar', 'Junagadh', 'Gandhinagar', 'Anand', 'Nadiad', 'Morbi', 'Mehsana', 'Bharuch', 'Vapi', 'Navsari', 'Valsad', 'Porbandar', 'Gandhidham', 'Bhuj', 'Palanpur', 'Patan', 'Godhra', 'Dahod', 'Veraval', 'Surendranagar', 'Amreli', 'Botad', 'Himmatnagar', 'Modasa', 'Lunawada', 'Chhota Udaipur', 'Rajpipla', 'Vyara', 'Ahwa', 'Khambhalia', 'Ankleshwar', 'Kalol', 'Deesa', 'Gondal', 'Jetpur', 'Wankaner', 'Mundra', 'Unjha', 'Visnagar', 'Halol', 'Dholka', 'Sanand', 'Bardoli', 'Mandvi', 'Anjar', 'Keshod', 'Upleta', 'Dhoraji', 'Mahuva', 'Palitana', 'Okha', 'Dwarka', 'Somnath', 'Una'],
  Haryana: ['Gurugram', 'Faridabad', 'Panipat', 'Ambala', 'Yamunanagar', 'Rohtak', 'Hisar', 'Karnal', 'Sonipat', 'Panchkula', 'Bhiwani', 'Sirsa', 'Bahadurgarh', 'Jind', 'Thanesar', 'Kaithal', 'Rewari', 'Palwal', 'Narnaul', 'Fatehabad', 'Jhajjar', 'Nuh', 'Charkhi Dadri', 'Kurukshetra'],
  'Himachal Pradesh': ['Shimla', 'Dharamshala', 'Solan', 'Mandi', 'Baddi', 'Nahan', 'Palampur', 'Sundernagar', 'Kullu', 'Manali', 'Hamirpur', 'Una', 'Bilaspur (HP)', 'Chamba', 'Kangra', 'Keylong', 'Reckong Peo', 'Parwanoo'],
  Jharkhand: ['Ranchi', 'Jamshedpur', 'Dhanbad', 'Bokaro', 'Deoghar', 'Hazaribagh', 'Giridih', 'Ramgarh', 'Phusro', 'Medininagar', 'Chaibasa', 'Dumka', 'Sahibganj', 'Godda', 'Chatra', 'Gumla', 'Lohardaga', 'Koderma', 'Pakur', 'Jamtara', 'Simdega', 'Latehar', 'Garhwa'],
  Karnataka: ['Bengaluru', 'Mysuru', 'Mangaluru', 'Hubballi', 'Dharwad', 'Belagavi', 'Kalaburagi', 'Davanagere', 'Ballari', 'Vijayapura', 'Shivamogga', 'Tumakuru', 'Raichur', 'Bidar', 'Hosapete', 'Udupi', 'Hassan', 'Chitradurga', 'Mandya', 'Kolar', 'Chikkamagaluru', 'Gadag', 'Bagalkot', 'Haveri', 'Karwar', 'Koppal', 'Chamarajanagar', 'Madikeri', 'Yadgir', 'Ramanagara', 'Chikkaballapur'],
  Kerala: ['Thiruvananthapuram', 'Kochi', 'Kozhikode', 'Thrissur', 'Kollam', 'Kannur', 'Alappuzha', 'Palakkad', 'Kottayam', 'Malappuram', 'Kasaragod', 'Pathanamthitta', 'Idukki', 'Wayanad', 'Ernakulam', 'Thalassery', 'Ponnani', 'Vadakara', 'Guruvayur', 'Kayamkulam'],
  'Madhya Pradesh': ['Indore', 'Bhopal', 'Jabalpur', 'Gwalior', 'Ujjain', 'Sagar', 'Dewas', 'Satna', 'Ratlam', 'Rewa', 'Murwara (Katni)', 'Singrauli', 'Burhanpur', 'Khandwa', 'Bhind', 'Chhindwara', 'Guna', 'Shivpuri', 'Vidisha', 'Chhatarpur', 'Damoh', 'Mandsaur', 'Khargone', 'Neemuch', 'Pithampur', 'Hoshangabad', 'Itarsi', 'Sehore', 'Betul', 'Seoni', 'Datia', 'Nagda', 'Dhar', 'Jhabua', 'Morena', 'Balaghat', 'Shahdol', 'Tikamgarh'],
  Maharashtra: ['Mumbai', 'Pune', 'Nagpur', 'Thane', 'Nashik', 'Aurangabad (Chhatrapati Sambhajinagar)', 'Solapur', 'Navi Mumbai', 'Kalyan', 'Vasai-Virar', 'Bhiwandi', 'Amravati', 'Kolhapur', 'Sangli', 'Jalgaon', 'Akola', 'Latur', 'Dhule', 'Ahmednagar (Ahilyanagar)', 'Chandrapur', 'Parbhani', 'Ichalkaranji', 'Jalna', 'Nanded', 'Satara', 'Beed', 'Yavatmal', 'Wardha', 'Gondia', 'Osmanabad (Dharashiv)', 'Ratnagiri', 'Sindhudurg', 'Palghar', 'Panvel', 'Malegaon', 'Bhusawal', 'Washim', 'Hingoli', 'Buldhana', 'Bhandara', 'Gadchiroli', 'Alibag', 'Baramati', 'Lonavala'],
  Manipur: ['Imphal', 'Thoubal', 'Bishnupur', 'Churachandpur', 'Kakching', 'Ukhrul', 'Senapati', 'Tamenglong', 'Chandel', 'Jiribam', 'Moreh'],
  Meghalaya: ['Shillong', 'Tura', 'Jowai', 'Nongstoin', 'Williamnagar', 'Baghmara', 'Resubelpara', 'Nongpoh', 'Mairang', 'Cherrapunji'],
  Mizoram: ['Aizawl', 'Lunglei', 'Champhai', 'Serchhip', 'Kolasib', 'Lawngtlai', 'Saiha', 'Mamit', 'Khawzawl', 'Saitual'],
  Nagaland: ['Kohima', 'Dimapur', 'Mokokchung', 'Tuensang', 'Wokha', 'Zunheboto', 'Mon', 'Phek', 'Kiphire', 'Longleng', 'Peren', 'Chumoukedima'],
  Odisha: ['Bhubaneswar', 'Cuttack', 'Rourkela', 'Berhampur', 'Sambalpur', 'Puri', 'Balasore', 'Bhadrak', 'Baripada', 'Jharsuguda', 'Jeypore', 'Bargarh', 'Angul', 'Dhenkanal', 'Kendrapara', 'Jajpur', 'Paradip', 'Rayagada', 'Koraput', 'Bolangir', 'Kendujhar', 'Sundargarh', 'Phulbani', 'Bhawanipatna', 'Nabarangpur', 'Malkangiri'],
  Punjab: ['Ludhiana', 'Amritsar', 'Jalandhar', 'Patiala', 'Bathinda', 'Mohali', 'Hoshiarpur', 'Pathankot', 'Moga', 'Batala', 'Abohar', 'Malerkotla', 'Khanna', 'Phagwara', 'Muktsar', 'Barnala', 'Rajpura', 'Firozpur', 'Kapurthala', 'Sangrur', 'Faridkot', 'Gurdaspur', 'Fazilka', 'Mansa', 'Rupnagar', 'Tarn Taran', 'Nawanshahr', 'Fatehgarh Sahib', 'Zirakpur'],
  Rajasthan: ['Jaipur', 'Jodhpur', 'Kota', 'Bikaner', 'Ajmer', 'Udaipur', 'Bhilwara', 'Alwar', 'Bharatpur', 'Sikar', 'Sri Ganganagar', 'Pali', 'Tonk', 'Kishangarh', 'Beawar', 'Hanumangarh', 'Dhaulpur', 'Gangapur City', 'Sawai Madhopur', 'Churu', 'Jhunjhunu', 'Barmer', 'Jaisalmer', 'Nagaur', 'Chittorgarh', 'Banswara', 'Dungarpur', 'Bundi', 'Jhalawar', 'Baran', 'Rajsamand', 'Sirohi', 'Abu Road', 'Jalore', 'Dausa', 'Karauli', 'Pratapgarh (Raj)', 'Balotra', 'Bhiwadi'],
  Sikkim: ['Gangtok', 'Namchi', 'Gyalshing', 'Mangan', 'Rangpo', 'Jorethang', 'Singtam', 'Pakyong', 'Soreng'],
  'Tamil Nadu': ['Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Tirunelveli', 'Tiruppur', 'Erode', 'Vellore', 'Thoothukudi', 'Dindigul', 'Thanjavur', 'Hosur', 'Nagercoil', 'Kanchipuram', 'Karur', 'Kumbakonam', 'Cuddalore', 'Tiruvannamalai', 'Pollachi', 'Rajapalayam', 'Sivakasi', 'Pudukkottai', 'Namakkal', 'Krishnagiri', 'Dharmapuri', 'Villupuram', 'Nagapattinam', 'Ramanathapuram', 'Virudhunagar', 'Ooty', 'Chengalpattu', 'Tiruvallur', 'Ariyalur', 'Perambalur', 'Theni', 'Sivaganga', 'Tenkasi', 'Ranipet', 'Kallakurichi', 'Mayiladuthurai', 'Tirupattur'],
  Telangana: ['Hyderabad', 'Warangal', 'Nizamabad', 'Karimnagar', 'Khammam', 'Ramagundam', 'Secunderabad', 'Mahbubnagar', 'Nalgonda', 'Adilabad', 'Siddipet', 'Suryapet', 'Miryalaguda', 'Jagtial', 'Mancherial', 'Kothagudem', 'Sangareddy', 'Medak', 'Kamareddy', 'Wanaparthy', 'Nirmal', 'Vikarabad', 'Bhongir', 'Jangaon'],
  Tripura: ['Agartala', 'Udaipur (Tripura)', 'Dharmanagar', 'Kailashahar', 'Belonia', 'Khowai', 'Ambassa', 'Teliamura', 'Sabroom', 'Bishalgarh', 'Sonamura'],
  'Uttar Pradesh': ['Lucknow', 'Kanpur', 'Ghaziabad', 'Agra', 'Varanasi', 'Meerut', 'Prayagraj', 'Bareilly', 'Aligarh', 'Moradabad', 'Saharanpur', 'Gorakhpur', 'Noida', 'Greater Noida', 'Firozabad', 'Jhansi', 'Muzaffarnagar', 'Mathura', 'Ayodhya', 'Rampur', 'Shahjahanpur', 'Farrukhabad', 'Mau', 'Hapur', 'Etawah', 'Mirzapur', 'Bulandshahr', 'Sambhal', 'Amroha', 'Hardoi', 'Fatehpur', 'Raebareli', 'Orai', 'Sitapur', 'Bahraich', 'Modinagar', 'Unnao', 'Jaunpur', 'Lakhimpur', 'Hathras', 'Banda', 'Pilibhit', 'Barabanki', 'Basti', 'Gonda', 'Azamgarh', 'Ballia', 'Sultanpur', 'Deoria', 'Etah', 'Mainpuri', 'Budaun', 'Bijnor', 'Ghazipur', 'Lalitpur', 'Kushinagar', 'Pratapgarh (UP)'],
  Uttarakhand: ['Dehradun', 'Haridwar', 'Roorkee', 'Haldwani', 'Rudrapur', 'Kashipur', 'Rishikesh', 'Nainital', 'Almora', 'Pithoragarh', 'Mussoorie', 'Kotdwar', 'Ramnagar', 'Pauri', 'Tehri', 'Uttarkashi', 'Chamoli', 'Bageshwar', 'Champawat', 'Rudraprayag'],
  'West Bengal': ['Kolkata', 'Howrah', 'Asansol', 'Siliguri', 'Durgapur', 'Bardhaman', 'Malda', 'Baharampur', 'Habra', 'Kharagpur', 'Haldia', 'Medinipur', 'Krishnanagar', 'Raiganj', 'Balurghat', 'Bankura', 'Purulia', 'Cooch Behar', 'Jalpaiguri', 'Darjeeling', 'Alipurduar', 'Tamluk', 'Barasat', 'Serampore', 'Chinsurah', 'Bolpur', 'Kalyani', 'Suri', 'Contai'],

  // ---------- Union Territories ----------
  'Andaman and Nicobar Islands': ['Port Blair', 'Car Nicobar', 'Mayabunder', 'Diglipur', 'Rangat', 'Havelock'],
  Chandigarh: ['Chandigarh'],
  'Dadra and Nagar Haveli and Daman and Diu': ['Silvassa', 'Daman', 'Diu', 'Naroli', 'Khanvel'],
  Delhi: ['New Delhi', 'Delhi', 'Dwarka', 'Rohini', 'Janakpuri', 'Laxmi Nagar', 'Karol Bagh', 'Chandni Chowk', 'Okhla', 'Narela', 'Saket', 'Shahdara', 'Mayur Vihar', 'Pitampura', 'Vasant Kunj'],
  'Jammu and Kashmir': ['Srinagar', 'Jammu', 'Anantnag', 'Baramulla', 'Sopore', 'Kathua', 'Udhampur', 'Rajouri', 'Poonch', 'Doda', 'Kupwara', 'Pulwama', 'Budgam', 'Ganderbal', 'Bandipora', 'Kulgam', 'Shopian', 'Samba', 'Reasi', 'Ramban', 'Kishtwar'],
  Ladakh: ['Leh', 'Kargil'],
  Lakshadweep: ['Kavaratti', 'Agatti', 'Minicoy', 'Amini', 'Andrott'],
  Puducherry: ['Puducherry', 'Karaikal', 'Mahe', 'Yanam'],
};

export const STATES = Object.keys(INDIA_LOCATIONS).sort((a, b) => a.localeCompare(b));

export function citiesOf(state) {
  return (INDIA_LOCATIONS[state] || []).slice().sort((a, b) => a.localeCompare(b));
}
