const userModel = require('../models/user.model');




module.exports.createUser = async ({
    firstname, lastname, email, password, phone
}) =>{
    if(!firstname || !lastname || !email || !password){
        throw new Error('please provide all fields');
}   
    const payload = {
        fullname:{
            firstname,
            lastname
        },
        email,
        password 
    };
    if (phone) {
        payload.phone = phone;
    }
    return userModel.create(payload);
}
